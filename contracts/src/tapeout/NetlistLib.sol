// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @title NetlistLib
/// @notice Turns a TAP-02 netlist into the gate words a Shroud proof takes as public inputs.
/// @dev Only NAND records are accepted. A NAND record is 7 bytes: 0x00, then two 24-bit
///      big-endian signal indices `a` and `b`. Its gate word is `a + b * 2^24`.
library NetlistLib {
    error NotNandOnly();
    error TooManyGates(uint256 gates, uint256 max);

    /// @notice Parse `netlist` and write its gate words into `out[offset ...]`, zero padded to `max`.
    /// @return gates The number of NAND gates in the netlist.
    function writeGateWords(bytes memory netlist, bytes32[] memory out, uint256 offset, uint256 max)
        internal
        pure
        returns (uint256 gates)
    {
        uint256 len = netlist.length;
        if (len % 7 != 0) revert NotNandOnly();
        gates = len / 7;
        if (gates > max) revert TooManyGates(gates, max);
        for (uint256 i = 0; i < gates; ++i) {
            uint256 word;
            // Load the 7-byte record into the low bytes of a word.
            assembly {
                word := shr(200, mload(add(add(netlist, 0x20), mul(i, 7))))
            }
            if (word >> 48 != 0) revert NotNandOnly(); // opcode byte must be 0x00
            uint256 a = (word >> 24) & 0xFFFFFF;
            uint256 b = word & 0xFFFFFF;
            out[offset + i] = bytes32(a | (b << 24));
        }
        // out[offset + gates ... offset + max) is already zero in a fresh array.
    }
}
