// SPDX-License-Identifier: Apache-2.0
// Copyright 2022 Aztec
pragma solidity ^0.8.27;

import {Honk, BaseZKHonkVerifier} from "./HonkBase.sol";

uint256 constant N = 16384;
uint256 constant LOG_N = 14;
uint256 constant NUMBER_OF_PUBLIC_INPUTS = 175;
uint256 constant VK_HASH = 0x2fcab83851b35c4f9dc37347eac243aa8f2775e875ffbc71cd5f6e4c2bd1787d;
library ActionVerifierKey {
    function loadVerificationKey() internal pure returns (Honk.VerificationKey memory) {
        Honk.VerificationKey memory vk = Honk.VerificationKey({
            circuitSize: uint256(16384),
            logCircuitSize: uint256(14),
            publicInputsSize: uint256(175),
            ql: Honk.G1Point({ 
               x: uint256(0x2d71fce4de33383732b426094836d96f9c8bfa3186458db19602c6720ae99f47),
               y: uint256(0x1446f69f1396fdbe4efe6f14907cc63c1ab9df57979af5040c0bedd8d2a5408b)
            }),
            qr: Honk.G1Point({ 
               x: uint256(0x2acffc2feb604f8e9dba6400f00803bad2d06797a454f7eeb90d9753a3015f4d),
               y: uint256(0x172411c9690f2d14940e9ffcb0915231e134cbf38883a6ecc9bdc6897608e598)
            }),
            qo: Honk.G1Point({ 
               x: uint256(0x2542b82160506e0aa4421ad763b3a1996fa952936212b04faeb00be583f265a1),
               y: uint256(0x1edd24283e415d0ae24a2669ecec90ecb73fc8f30fc95246220599ef8dfc7a59)
            }),
            q4: Honk.G1Point({ 
               x: uint256(0x0fc49a841a34460ebbbfba7bff2d8468c793d18b6ab2ae30d3aa2eb70e84ee20),
               y: uint256(0x20108c9cb0afffad220457b7b979fc8d61f4ab0f0e2e91f35d8d77e53ce65636)
            }),
            qm: Honk.G1Point({ 
               x: uint256(0x0a52e040b322e12e3844a4a2a3127e19dd47f7509453d558c1d50ab68a19b9bd),
               y: uint256(0x13b21f778eea13e80025226ba5326bee83d4fc394532dbf4fc34c44c536faf73)
            }),
            qc: Honk.G1Point({ 
               x: uint256(0x058a873e92a9fc8934207b817a4c9499f885267a0e8e24c494fbb48fa5f962cd),
               y: uint256(0x1610918c458981504dc3cac0bafe56a0a4b60c0de6308325bfb4c7ecbb466b4f)
            }),
            qLookup: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qArith: Honk.G1Point({ 
               x: uint256(0x1381e645270581e143e33bceb3b9c0040280718fd60117392c7dc0f58d35d693),
               y: uint256(0x1e15734427d593b44c4851fdcab434a00a93cea68199560f91c7f76055fe9584)
            }),
            qDeltaRange: Honk.G1Point({ 
               x: uint256(0x1c244138d35ff0b77288dcd9417f3c892b3f6ab031cc023b5046f5ef38fe9c45),
               y: uint256(0x1059b3a8ff970ed9faf2d20a30d00eff63d21b9ff59b095890efaeca43a29335)
            }),
            qElliptic: Honk.G1Point({ 
               x: uint256(0x1e2a4a63a94bccd28a4f99d5518d204b432d3a06f16c85c9274e7efe6a4eadee),
               y: uint256(0x09b0040e6af2377bf31915748b90c8bf7d68c6efa0ab0d5f59e5da8f4cf9dc54)
            }),
            qMemory: Honk.G1Point({ 
               x: uint256(0x05c587be53049e356042632d95b25709bb6c64c05042be85ac11a413a256c401),
               y: uint256(0x05ac1af2523088a574f708cad02bfaaeafd4fb729ac461fe7146836fa7f4384d)
            }),
            qNnf: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qPoseidon2External: Honk.G1Point({ 
               x: uint256(0x1bfbbf243c35df0061a548be8e2fa9a097c95cf303151e8c78d4983f49eae132),
               y: uint256(0x29fb8ba3f49f319673383fcf9e3923449fd5393e36ddeaa45e0908518ddd39b2)
            }),
            qPoseidon2Internal: Honk.G1Point({ 
               x: uint256(0x0d60ec03e78dc76cd19664df13720c88dbdb3ace0a81ab404ee2e968c17473eb),
               y: uint256(0x09ed314eda12ff7bbe36c10d8519e689191ec1b65daaff2ff61758f8cf5b4772)
            }),
            s1: Honk.G1Point({ 
               x: uint256(0x2d4229ee2e8ad68a79fcf24bec5f16cf4c6cd66868757b5f216240355ec6d5c3),
               y: uint256(0x287c7707f198bca6e966fee561616936be06e482caa9fa82902b77a8c73950ba)
            }),
            s2: Honk.G1Point({ 
               x: uint256(0x07472bb1c7aa7216b9999b0bf5cb475b3daadabc684f14c7cd06466e34d10ee2),
               y: uint256(0x28c71afa3f8847217e589540b35a7eca83d158979638d39afb797cbfeacae739)
            }),
            s3: Honk.G1Point({ 
               x: uint256(0x1af4081a2d480dcdbf6d94d7746de5e2af67dc999c11f9a3967e47dd196d7fca),
               y: uint256(0x12ee7f89155b51ad99b40c82e169e691ad9e766f32d31224705cd4437e40499d)
            }),
            s4: Honk.G1Point({ 
               x: uint256(0x2390a89c015124111d9a2575dfa7a5aadd22582b45e4a501fa0426a8340f81b2),
               y: uint256(0x22fcb321daf787af6355aa24750784d8e8b74cda405b887bbee645a86210bdb6)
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
               x: uint256(0x269586fffe644d3701fe3da7b09d71363817c4f986cf8a97ce87d0bf9233f409),
               y: uint256(0x2e20a1391bb44d891f3a2b5ec0a19f8085ba3011e167f3d30508a973f98baf44)
            }),
            id2: Honk.G1Point({ 
               x: uint256(0x11a9d41ef3aabf70aa90a2586321533a61a06584e72f4a1a9c133bf8dd6aa942),
               y: uint256(0x0a6a6560d150274a3ec773c7a481af46717024c9c5834a7caaab6d52d3b6bbf6)
            }),
            id3: Honk.G1Point({ 
               x: uint256(0x2f0d9816e720a499808f20f2008b86d83a74bc5ca5967989870344f9cc9caa6a),
               y: uint256(0x066ffb9032eba3cabbcd252860c4c560ae92100da54134a79c78deda6a114154)
            }),
            id4: Honk.G1Point({ 
               x: uint256(0x242caaad6797246f7cea5736ce870790503cd7fb6fb46e4706106336d9cb168a),
               y: uint256(0x2dd4f1d3213186d8ce0937e99f05d258e04b496f670768aaf35f7ae308221a66)
            }),
            lagrangeFirst: Honk.G1Point({ 
               x: uint256(0x2a56ce41f6b0be13b9c26747621b821eee81b23a887f299049b14c11e98460d6),
               y: uint256(0x1aa98f2de3ddda547d8f6de4e725ded5827d6338c78656c0d12ca1aea6ef2c7c)
            }),
            lagrangeLast: Honk.G1Point({ 
               x: uint256(0x0ad568d699a72a11757c6136cfc58b1ab4d4c08a36887a70939cdd207acf2b66),
               y: uint256(0x285e67d35c5f54be96eafbdfa6b0af8c564a21eda667eb444911e0bd215a6881)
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
