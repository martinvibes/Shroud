// SPDX-License-Identifier: Apache-2.0
// Copyright 2022 Aztec
pragma solidity ^0.8.27;

import {Honk, BaseZKHonkVerifier} from "./HonkBase.sol";

uint256 constant N = 65536;
uint256 constant LOG_N = 16;
uint256 constant NUMBER_OF_PUBLIC_INPUTS = 175;
uint256 constant VK_HASH = 0x084b4a7d441f9d42af9f9c73720b73bce5b94a6d50086ac791688cfa69c4e3a9;
library ActionVerifierKey {
    function loadVerificationKey() internal pure returns (Honk.VerificationKey memory) {
        Honk.VerificationKey memory vk = Honk.VerificationKey({
            circuitSize: uint256(65536),
            logCircuitSize: uint256(16),
            publicInputsSize: uint256(175),
            ql: Honk.G1Point({ 
               x: uint256(0x02856c4247f3c39228ffb3f26a578c366dd90b27260da7c5293be3a634f8e953),
               y: uint256(0x0a7ed3e3fb156a7363e77e7dded18384859d1da16fb6a0dced47feec85eae3c7)
            }),
            qr: Honk.G1Point({ 
               x: uint256(0x2b063a05147156692bfb17e26f60c2540a435290e1e079f565cdd506706a05c1),
               y: uint256(0x1fb52ccf8418f4d79246e8a6adad7d096f9d5468081f8b39981aa0cb2fea6d7c)
            }),
            qo: Honk.G1Point({ 
               x: uint256(0x1e529117af9cb88688e582fd2c49f0ede9784618aa43dbd036ac4d293ca6be8a),
               y: uint256(0x195fe7241185609fe3c83a29d01e00f6f05941b8a0bb452f9327830575b26f64)
            }),
            q4: Honk.G1Point({ 
               x: uint256(0x17e712d4487a049fc966798d2d865f0191354692baadc698e1def3a15e4747d5),
               y: uint256(0x26e8a51c6acaa49cc37a4335bc7d623ef8c4ea8da985b84312a5d215118f6d32)
            }),
            qm: Honk.G1Point({ 
               x: uint256(0x02be3b43c3fa8405767918d7f55a882357a2fb05d78b7d635874b9c59e57a390),
               y: uint256(0x0420cd98985aaf0403ab4f284fbd6c3742b52e8ddf613733c058c254c851bd04)
            }),
            qc: Honk.G1Point({ 
               x: uint256(0x297c557132629c3bdd25ae4889f10bf669b70db2f8f7ffa8c6a406cd533ae7c0),
               y: uint256(0x045b787b7a2fbc928617dda0c9f291e2286e13c6d5f0b8cfa00d122d696a0954)
            }),
            qLookup: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qArith: Honk.G1Point({ 
               x: uint256(0x2c056976486bdb160f9dc0e560f8de741affb1a60e5ec4d283b393e51356ff54),
               y: uint256(0x271f8b1390a627b213fc606a56c65d080e9f3bf771e327f35068ae5c6ad3d347)
            }),
            qDeltaRange: Honk.G1Point({ 
               x: uint256(0x1524b390cacc8e217d61b766e7d236669c274f2fdd3f66fa0921535b111d18e3),
               y: uint256(0x105fa48bad2d9ebd7877e8f9dbd3156091c113b6b4fffa3b5033b3018782b75c)
            }),
            qElliptic: Honk.G1Point({ 
               x: uint256(0x2a35fe48fabbae137c7bda7da9d63a83b170b6a1dff08bc41f5cca52ac0cad56),
               y: uint256(0x0079683631e787c7e4d163105b13b2f5df4823fa59dbec6ec473d36aa8c523b1)
            }),
            qMemory: Honk.G1Point({ 
               x: uint256(0x2375dc2cc8b4d7c7197c8232854498636e5fa71b57e14399d15295e1cc430617),
               y: uint256(0x276431223b90a3574c51dd51660a35b4a9d09050fe90536f8388830ee157ea45)
            }),
            qNnf: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qPoseidon2External: Honk.G1Point({ 
               x: uint256(0x1abdabbdb7151c96d793c656b1dddacf4ea9fab0051677407900d5397e81c2c8),
               y: uint256(0x082ce4cc4ab1b2e808f9e3d70fab1527cfb22a31b24825fa6d659bc35768b34b)
            }),
            qPoseidon2Internal: Honk.G1Point({ 
               x: uint256(0x241455966c52d4f1c4c33865abc32be32a75878854f201ffd1c916c78b1a0abc),
               y: uint256(0x0c013e990af484aab1d6b6fa4b5929f4c3f2c6b368b67b5558fed13435ed54dd)
            }),
            s1: Honk.G1Point({ 
               x: uint256(0x2793c04238ef2f7b48b951b0f791134efa9a4f498af0986e3ea43846a53cd77e),
               y: uint256(0x1ef2f310731d5ec2002e5051c95a33e263e944fc319f97c545b24034dc4a325d)
            }),
            s2: Honk.G1Point({ 
               x: uint256(0x0383be181afa64ce3567bf5bca54e9b74977981770134088f42f622baf2e9afb),
               y: uint256(0x26575e71480cb7c00c9d539884e3a45f7941c02240d051e89d4374172064855d)
            }),
            s3: Honk.G1Point({ 
               x: uint256(0x16e15168d0946b9695fc330a21c59a13763b052081fdb08f33e76c0a2b2d38d0),
               y: uint256(0x0b54f19594f0839718d6339ff5627de497a8fd1de6c51e03caa25a056ce99ad2)
            }),
            s4: Honk.G1Point({ 
               x: uint256(0x2d3f79409e08632e7a143d24300f44d217172c4274b5deeccd436e87aa48e8a3),
               y: uint256(0x2dc47cbfb3e81387bf1483f9b28e92cb16e5d2038510ad26f3e0480d654975ae)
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
               x: uint256(0x2b3617620fdc4eb95dff621b5031e8f775b29489f7b3bfe0e06a4f4bfce3e758),
               y: uint256(0x12d4685b200e25714b37f85d10c0ffbc3c51ef2de765072db91fb92035d468e6)
            }),
            id2: Honk.G1Point({ 
               x: uint256(0x12f5e0a5373bf1cdda0889f53af210e4d2779ef677cdb737cb8e6bc9757a66fe),
               y: uint256(0x0ffa76d2f726a14d480242576a7947143b0373c275bd1730112cf9af2bc72732)
            }),
            id3: Honk.G1Point({ 
               x: uint256(0x2e73efeaf401b3aa156dc975cbe23adfac67fdf891fb254610588520553d1c47),
               y: uint256(0x1cc798fcdac3f65e20ab9a3ee17a3e2cb889716c98479e6fd57ba5e8873bb130)
            }),
            id4: Honk.G1Point({ 
               x: uint256(0x1c0bdc4ae954419e620608f450da997ae93091f0de3bb65e3abc2cb4bdb17b3b),
               y: uint256(0x0d7f420c260dd466432e8c379e5c7bbc5aeb7b960a37b4a367a489cd7b80d30c)
            }),
            lagrangeFirst: Honk.G1Point({ 
               x: uint256(0x2a56ce41f6b0be13b9c26747621b821eee81b23a887f299049b14c11e98460d6),
               y: uint256(0x1aa98f2de3ddda547d8f6de4e725ded5827d6338c78656c0d12ca1aea6ef2c7c)
            }),
            lagrangeLast: Honk.G1Point({ 
               x: uint256(0x0148f3d2c7846aef1b0db13d47aad91a7737dc3220bebd89cb4d313ec0add18d),
               y: uint256(0x2af75ce7671f501186b24c978f3847fbd0b32c087b78dcf6445ceede49b094e8)
            })
        });
        return vk;
    }
}

contract ActionVerifier is BaseZKHonkVerifier(N, LOG_N, VK_HASH, NUMBER_OF_PUBLIC_INPUTS) {
     function loadVerificationKey() internal pure override returns (Honk.VerificationKey memory) {
       return ActionVerifierKey.loadVerificationKey();
    }
}
