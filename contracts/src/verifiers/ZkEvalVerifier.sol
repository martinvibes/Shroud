// SPDX-License-Identifier: Apache-2.0
// Copyright 2022 Aztec
pragma solidity ^0.8.27;

import {Honk, BaseZKHonkVerifier} from "./HonkBase.sol";

uint256 constant N = 16384;
uint256 constant LOG_N = 14;
uint256 constant NUMBER_OF_PUBLIC_INPUTS = 141;
uint256 constant VK_HASH = 0x2479c655f9228ab470d5ef0935c38a54e2232c5c440f5ea0150501a5024993aa;
library ZkEvalVerifierKey {
    function loadVerificationKey() internal pure returns (Honk.VerificationKey memory) {
        Honk.VerificationKey memory vk = Honk.VerificationKey({
            circuitSize: uint256(16384),
            logCircuitSize: uint256(14),
            publicInputsSize: uint256(141),
            ql: Honk.G1Point({ 
               x: uint256(0x08149d0a9a7a62a439c99699823cfb07c4a48877577061a6baa04f9cf7ee009d),
               y: uint256(0x0d53406caa93b31f805a2053a99cac8acf0214393e11134435e8b0742cb5ebf8)
            }),
            qr: Honk.G1Point({ 
               x: uint256(0x24485360d29cfde21579015342028100538d757cb5e57cd4b8796b93789d7b25),
               y: uint256(0x21125d74bd8e4557d848ad3beede7eeeae9b58e24a6be0869ec861e0751a4d06)
            }),
            qo: Honk.G1Point({ 
               x: uint256(0x0d8de1f40d20a6a57c4b0ed4f2e18870d18f351cf7736276fb9717c8a9e9741c),
               y: uint256(0x06f9be3dd5faf278557e82422172118a34cb14f0f6c7485197512531201ea27e)
            }),
            q4: Honk.G1Point({ 
               x: uint256(0x0b0fb11a9c45f93c41a1d872115aa6628ad229d89532cf2e2d527d290f00d7bc),
               y: uint256(0x231bf12b070baf5f6de8ccab2575032876febeba5169f70e2b660faf2a7717f5)
            }),
            qm: Honk.G1Point({ 
               x: uint256(0x2e3019d67c1982607cabe15c2cbf46ca1eca89830d640e398ebd244c08fe7795),
               y: uint256(0x158d87eb04b0485bd616fef76c77f1728a6a29f0d118107a7eb5a28d37188380)
            }),
            qc: Honk.G1Point({ 
               x: uint256(0x151bfad4fa977764d42fce60092a80d194b10d553db6db723a700155272407cf),
               y: uint256(0x0f1d6d7361ea3d53bd51125472c0527814d749596956e8182ef1ba090f52f7fb)
            }),
            qLookup: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qArith: Honk.G1Point({ 
               x: uint256(0x22df5bedef9ee3e65526a5059e97e6d3d9256a7311e5f046bf73706c1a2eb7dd),
               y: uint256(0x0080e06d9ed9d71af423e4b1760af8752db17e0a6e658d19bcc7f4e4dd62c57c)
            }),
            qDeltaRange: Honk.G1Point({ 
               x: uint256(0x099d4d7643997b6a292184ae2f0944d081900a8b76de0d845aa1cb478c903a96),
               y: uint256(0x0f940d7bf21747853c2bcddf9cb261d1bb8949adf6f74bd14546dc27e6ede2b3)
            }),
            qElliptic: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qMemory: Honk.G1Point({ 
               x: uint256(0x253599dac3708cd4773bdb130c722ef92e23e8ef44d0e73f2d3ce43b56510fe9),
               y: uint256(0x1a8165e0055b297df55ac4eda3ab1fcd0c043a972d7df8215ca3e78b5b75b99c)
            }),
            qNnf: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qPoseidon2External: Honk.G1Point({ 
               x: uint256(0x0d06a4b6e602ce958ecaa363bbbb7e08497a5776f6ee8d8e333019c2c7500626),
               y: uint256(0x0e2007d83dad6390d23b556ff31ee986b24ae2499af40576cb93f83d03aa73e1)
            }),
            qPoseidon2Internal: Honk.G1Point({ 
               x: uint256(0x035d3520a1d0751b27a2ecb210c0229996d7a33e1da374c2aebe315af1befa1d),
               y: uint256(0x02c283bfcce5f4849ff74f278eee85bddf54818fe6f54d1b9c993aaefdaed7e0)
            }),
            s1: Honk.G1Point({ 
               x: uint256(0x1b5e02a68b87d8980f30880ef10cb498fc032ebef908742f90ac20665a4958c8),
               y: uint256(0x1af352e181f0c9a789608ca1659206401bb346fcd7404dc43bab4fc81795cf56)
            }),
            s2: Honk.G1Point({ 
               x: uint256(0x25f90a9667763a19c4145be6a92750aab9775814c2bc53ab994f099c4dbf9ba8),
               y: uint256(0x055d1a34f66b2baef57963e9958d2d09e03c8bfe12edf803967330c785deaf3b)
            }),
            s3: Honk.G1Point({ 
               x: uint256(0x2f7b5a29a0f7f024dfae6d327328c54eeb7aff062f0f419cd9c110f77c179aa2),
               y: uint256(0x2be523a238e07368d7ddc435e843d04a2d748d2551caa0ae5b79c1b1a11b19ed)
            }),
            s4: Honk.G1Point({ 
               x: uint256(0x00dd208d623a23df015c96cebf64f73059c88f89e9d3bf6de4d0a06be672ee64),
               y: uint256(0x1b6a825c99f51a1a5e6dd0f8921d0dc9e78f5f28532d6e0bcafb93f9b9d8e805)
            }),
            t1: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            t2: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            t3: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            t4: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            id1: Honk.G1Point({ 
               x: uint256(0x00d8ed0cebac7370d4ade8d62d2f725926f0058dbba53721061c8c34000c66bd),
               y: uint256(0x0d1a48f2bd582532500dea9506614bf3b7d19c3464e56247307f36dc5d15fbf2)
            }),
            id2: Honk.G1Point({ 
               x: uint256(0x083f117ee081850373386213e20f60dae0872fc99acd83f0a2ccd3079c50e3ce),
               y: uint256(0x0a12e8eadeeb694501b4822e7fb83f025f5c10721f04ecdb6b9a46e04e004c52)
            }),
            id3: Honk.G1Point({ 
               x: uint256(0x0815f8e176641a741918ed5da976b69415c2cc43fcb4f1f46cc4439c072ce24d),
               y: uint256(0x2052af2c31450f044fce49fa4df8b1cdef5fe8b2e51bba94c91f5c006c8c4c1c)
            }),
            id4: Honk.G1Point({ 
               x: uint256(0x1375e5306093822947f6b3bdaabb85ea0fb4a0b02d0c6242004f8eb4e58e6d90),
               y: uint256(0x16fa2635d85a1b4eb80f3ec91b20ff50455af1134c3d805659bd7253cdfa649a)
            }),
            lagrangeFirst: Honk.G1Point({ 
               x: uint256(0x2a56ce41f6b0be13b9c26747621b821eee81b23a887f299049b14c11e98460d6),
               y: uint256(0x1aa98f2de3ddda547d8f6de4e725ded5827d6338c78656c0d12ca1aea6ef2c7c)
            }),
            lagrangeLast: Honk.G1Point({ 
               x: uint256(0x194ff0dac8b8f450d167e054408aa08a731bace2d33996d22a4fc2012692972e),
               y: uint256(0x278aabc77372dd41fbae24829d136820bc8f4cfe2f3a87d0f05898be56dd2e8c)
            })
        });
        return vk;
    }
}

contract ZkEvalVerifier is BaseZKHonkVerifier(N, LOG_N, VK_HASH, NUMBER_OF_PUBLIC_INPUTS) {
     function loadVerificationKey() internal pure override returns (Honk.VerificationKey memory) {
       return ZkEvalVerifierKey.loadVerificationKey();
    }
}
