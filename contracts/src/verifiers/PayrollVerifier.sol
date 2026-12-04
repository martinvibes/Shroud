// SPDX-License-Identifier: Apache-2.0
// Copyright 2022 Aztec
pragma solidity ^0.8.27;

import {Honk, BaseZKHonkVerifier} from "./HonkBase.sol";

uint256 constant N = 65536;
uint256 constant LOG_N = 16;
uint256 constant NUMBER_OF_PUBLIC_INPUTS = 306;
uint256 constant VK_HASH = 0x13919f3ca765d9c9fc857b0177cf8fe361f1a168071761a6fd2d63c3341839bd;
library PayrollVerifierKey {
    function loadVerificationKey() internal pure returns (Honk.VerificationKey memory) {
        Honk.VerificationKey memory vk = Honk.VerificationKey({
            circuitSize: uint256(65536),
            logCircuitSize: uint256(16),
            publicInputsSize: uint256(306),
            ql: Honk.G1Point({ 
               x: uint256(0x237317187c33b9e2560b9a5bcbf4091da6e280cf4711eefb430936f0932ce5c1),
               y: uint256(0x0bc093ee50ff8956a6e37fe950a7be184bdac137f1e9b54c78e5a04cce450021)
            }),
            qr: Honk.G1Point({ 
               x: uint256(0x087c3c848f03bb2e0faedabe17dc802894d7318d841a35fa22e8bef059412254),
               y: uint256(0x1d9de8d0c959c6d4df960bff740e7f5c5292bafa1579a457a033587d9537d2d1)
            }),
            qo: Honk.G1Point({ 
               x: uint256(0x2c880995cab716a44d3c078991086aee2ca76d879124a0f3fcaa6b5bffe652b5),
               y: uint256(0x25dcc6d5fd640f93c7e6f07969d81fc836d9105df8f16ac7579011e8204919da)
            }),
            q4: Honk.G1Point({ 
               x: uint256(0x0441a25314570e12c61e48f20f3b0899dcababcdb9b9a355152a3bcd82cf12eb),
               y: uint256(0x22f32b3ddcb85ed83e3f23d1ef2ce564e12a7def6b0b6cd869b74cce35f6e0ff)
            }),
            qm: Honk.G1Point({ 
               x: uint256(0x01ae4a53d6b3fda70049618f995eb5f539d59e9c3b7319d6f861f91a355501bc),
               y: uint256(0x0670fdf4a7c2770981b32c379b63e03cc4788e893a9b23fc700e4332c4b6895c)
            }),
            qc: Honk.G1Point({ 
               x: uint256(0x0f3ddd6a026d987ddb7e761a01f25317248f896a60cbcc07bba05279acbf96db),
               y: uint256(0x2b9c973514c0462f47389d4b071020dc1d3f4ec9300300d0233f8573967f92d1)
            }),
            qLookup: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qArith: Honk.G1Point({ 
               x: uint256(0x2af1f17f3ed3b48d59b8ffe8513c7a78deb968710a167a879a491ecd6ed84f65),
               y: uint256(0x2f518e446d64eb2b0aefd4dcb7642c09040d80cd7c197a8ce538a83fe713a984)
            }),
            qDeltaRange: Honk.G1Point({ 
               x: uint256(0x0570c2ad29d552c4a45b0ceeab5ce4e8ba94ea8287ec104291de0076e69ee1b4),
               y: uint256(0x0368eab1e769969d0557f78bd346df10b631cc76487993ad0d8a067b63b62f91)
            }),
            qElliptic: Honk.G1Point({ 
               x: uint256(0x0a7c3617cab40ae3eb22ccaf307ffa908d194168a083bc8a5b7f28687aaa3303),
               y: uint256(0x29caca3aacf0bfe23b4ab765d1c289266bd75d37d9e94c118e85ce88ff70da89)
            }),
            qMemory: Honk.G1Point({ 
               x: uint256(0x2eff463da4a93b66b5de405d8ef8f62d3935cf659c74037a4b4ef73676117ed8),
               y: uint256(0x2b3449fe741057f4287a5a41f725fff3c2c08fdd331b93db25e17968202ef999)
            }),
            qNnf: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qPoseidon2External: Honk.G1Point({ 
               x: uint256(0x0b8b28416549ea5dec22a46da18c229e301136512e3ea0473b2e7f110cb8c489),
               y: uint256(0x10a0cc10db93e1f997219f9af9ef41149a145f47516f8eda3dbd8632a0ffb43c)
            }),
            qPoseidon2Internal: Honk.G1Point({ 
               x: uint256(0x230081420bbf74697fcec9675baaf31ada84506a8b63a54cc03bc3dd4fb2c76c),
               y: uint256(0x06e93ecfcb57c718f8aca7963409ac626549f41fa2a695607d1d93fed38bf43c)
            }),
            s1: Honk.G1Point({ 
               x: uint256(0x06086422fc3e9b6e0738c73a285af5eb45ef956260df4522f903832b9ef4fa0b),
               y: uint256(0x19117c586f0a6c3ac10c24924403cc0e9e578d025417240f2e3e39c288da1623)
            }),
            s2: Honk.G1Point({ 
               x: uint256(0x2aee89ce8f1017c8e7cf8d56ad77055abd8f88a4b1330102ce8de2c6c8bd5337),
               y: uint256(0x06100238bfaf86130a20db70d00c9bf5a4a7fcdc7b0e6d54d654649397c7226c)
            }),
            s3: Honk.G1Point({ 
               x: uint256(0x09f2e51563ea78c5baccd7962f35dd92f58f3ea2aad99eb1a3b0ca3ae60383b3),
               y: uint256(0x0c49a828a20442567e95c855e0061808dc3a10466ac97e6514ca83d0ab5a3db7)
            }),
            s4: Honk.G1Point({ 
               x: uint256(0x1aecc5e2c913f1a087ab2c6fc15f7a9c36b912deeb0fcd7844da57e60f595dc1),
               y: uint256(0x28a497b299e9cae9a72d8ff547f22c53a292b27dd157451f10832dbf290490f3)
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
               x: uint256(0x00852678c0cbc712a49b76fd1037f8a618452259ab7645e3e00f42e95a891c7b),
               y: uint256(0x1b327b097220baad0e71aed80d5f620ec825b9add90136d0594fdfd4d4ca8eca)
            }),
            id2: Honk.G1Point({ 
               x: uint256(0x0397426b507b59a9ed0caf83e6e39d6391bce10ae94b321a03246cd0985700a7),
               y: uint256(0x1c203723d6e72a111ac5a4d492d8a861eaf0ff5b4411b75f3892967cbefa4cb7)
            }),
            id3: Honk.G1Point({ 
               x: uint256(0x2761e6745d5380329e50659a8f7c441c0f33badbb65acbc6e7a4e770a7e98b70),
               y: uint256(0x030a908e635984d22d267153aba584ada99988b21400461e1a2a6b68c86c7c56)
            }),
            id4: Honk.G1Point({ 
               x: uint256(0x0339d0fc4b9c130fb4c3defd8bfcb37eb22577580203fabff3e82db0acc969f7),
               y: uint256(0x150efe9d581c565145e5b7d88cea152979925520cd9b5fd573609fc588ccfcba)
            }),
            lagrangeFirst: Honk.G1Point({ 
               x: uint256(0x2a56ce41f6b0be13b9c26747621b821eee81b23a887f299049b14c11e98460d6),
               y: uint256(0x1aa98f2de3ddda547d8f6de4e725ded5827d6338c78656c0d12ca1aea6ef2c7c)
            }),
            lagrangeLast: Honk.G1Point({ 
               x: uint256(0x1691a98e2280cdc266b71df7149997de15992cdb4c303a55c1b379fca5b12d68),
               y: uint256(0x19e1b96efc156817942625988b5e2473551fa23e3da05af1e80ac36614cde4dc)
            })
        });
        return vk;
    }
}

contract PayrollVerifier is BaseZKHonkVerifier(N, LOG_N, VK_HASH, NUMBER_OF_PUBLIC_INPUTS) {
     function loadVerificationKey() internal pure override returns (Honk.VerificationKey memory) {
       return PayrollVerifierKey.loadVerificationKey();
    }
}
