// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ITapeOutFactory, ITapeOutProcessor} from "./tapeout/ITapeOut.sol";
import {NetlistLib} from "./tapeout/NetlistLib.sol";

interface IHonkVerifier {
    function verify(bytes calldata proof, bytes32[] calldata publicInputs) external view returns (bool);
}

/// @title ZkEval
/// @notice Checks a proof that a TapeOut chip produced `outputs` on inputs that stay hidden.
/// @dev The netlist is read from the TapeOut processor at verification time and passed to the
///      verifier as public inputs, so a proof is only valid for that exact on-chain chip.
///      One verifier serves every NAND-only chip of up to 16 inputs, 128 gates and 8 outputs.
contract ZkEval {
    uint256 public constant MAX_IN = 16;
    uint256 public constant MAX_GATES = 128;
    uint256 public constant MAX_OUT = 8;

    IHonkVerifier public immutable verifier;
    ITapeOutFactory public immutable factory;

    error NotAProcessor(address processor);
    error UnsupportedChip();

    constructor(IHonkVerifier verifier_, ITapeOutFactory factory_) {
        verifier = verifier_;
        factory = factory_;
    }

    /// @notice True if `proof` shows that circuit `id` on `processor` outputs `outputs` for the
    ///         hidden inputs committed to by `inputCommitment`.
    /// @param inputCommitment Poseidon2(packed inputs, salt), chosen by the prover.
    /// @param outputs The chip's output pins, packed least significant bit first.
    function verify(address processor, uint256 id, bytes32 inputCommitment, uint256 outputs, bytes calldata proof)
        external
        view
        returns (bool)
    {
        if (!factory.isCPU(processor)) revert NotAProcessor(processor);
        (uint32 nIn, uint32 nOut, uint32 nState,) = ITapeOutProcessor(processor).circuitInfo(id);
        if (nState != 0 || nIn > MAX_IN || nOut == 0 || nOut > MAX_OUT) revert UnsupportedChip();

        // Public inputs, in the circuit's order:
        // input_commitment, n_in, n_out, g, gates[MAX_GATES], outputs.
        bytes32[] memory pis = new bytes32[](5 + MAX_GATES);
        pis[0] = inputCommitment;
        pis[1] = bytes32(uint256(nIn));
        pis[2] = bytes32(uint256(nOut));
        uint256 gates = NetlistLib.writeGateWords(ITapeOutProcessor(processor).netlist(id), pis, 4, MAX_GATES);
        pis[3] = bytes32(gates);
        pis[4 + MAX_GATES] = bytes32(outputs);
        return verifier.verify(proof, pis);
    }
}
