// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @notice The parts of a TapeOut processor that Shroud reads (TAP-02 §6).
interface ITapeOutProcessor {
    /// @notice Evaluate a stateless circuit. Pins are packed least significant bit first.
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);

    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);

    /// @notice The circuit's stored netlist bytes.
    function netlist(uint256 id) external view returns (bytes memory);
}

/// @notice The TapeOut processor factory.
interface ITapeOutFactory {
    /// @notice True if `processor` was created by this factory.
    function isCPU(address processor) external view returns (bool);
}
