// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {ZkEval, IHonkVerifier} from "../src/ZkEval.sol";
import {ITapeOutFactory} from "../src/tapeout/ITapeOut.sol";
import {ZkEvalVerifier} from "../src/verifiers/ZkEvalVerifier.sol";

/// @notice Gate 1, on a fork of X Layer mainnet: a proof made off-chain for a real TapeOut chip is
///         accepted only when the netlist read live from the real processor matches it.
contract ZkEvalForkTest is Test {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;

    ZkEval zk;
    address processor;
    uint256 circuitId;
    bytes32 inputCommitment;
    uint256 outputs;
    bytes proof;

    function setUp() public {
        vm.createSelectFork(vm.envOr("XLAYER_RPC", string("https://rpc.xlayer.tech")));
        zk = new ZkEval(IHonkVerifier(address(new ZkEvalVerifier())), ITapeOutFactory(FACTORY));
        string memory f = vm.readFile("test/fixtures/zkeval_chip65.json");
        processor = vm.parseJsonAddress(f, ".processor");
        circuitId = vm.parseJsonUint(f, ".circuitId");
        inputCommitment = vm.parseJsonBytes32(f, ".inputCommitment");
        outputs = vm.parseJsonUint(f, ".outputs");
        proof = vm.parseJsonBytes(f, ".proof");
    }

    function test_acceptsProofForTheRealChip() public {
        uint256 g = gasleft();
        bool ok = zk.verify(processor, circuitId, inputCommitment, outputs, proof);
        emit log_named_uint("verify gas", g - gasleft());
        assertTrue(ok);
    }

    function test_rejectsWrongOutput() public {
        vm.expectRevert();
        zk.verify(processor, circuitId, inputCommitment, outputs ^ 1, proof);
    }

    function test_rejectsADifferentChip() public {
        // Circuit 500 on the same processor is a different netlist, so the same proof must fail.
        vm.expectRevert();
        zk.verify(processor, 500, inputCommitment, outputs, proof);
    }

    function test_rejectsAnAddressThatIsNotAProcessor() public {
        vm.expectRevert(abi.encodeWithSelector(ZkEval.NotAProcessor.selector, address(this)));
        zk.verify(address(this), circuitId, inputCommitment, outputs, proof);
    }
}
