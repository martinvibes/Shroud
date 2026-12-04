// SPDX-License-Identifier: Apache-2.0
// Copyright 2022 Aztec
pragma solidity ^0.8.27;

import {Honk, BaseZKHonkVerifier} from "./HonkBase.sol";

uint256 constant N = 16384;
uint256 constant LOG_N = 14;
uint256 constant NUMBER_OF_PUBLIC_INPUTS = 141;
uint256 constant VK_HASH = 0x284bf4e598f7cd7c010074529357b776ad7fcc98bb253dc32f698e9732821cb7;
library ZkEvalVerifierKey {
    function loadVerificationKey() internal pure returns (Honk.VerificationKey memory) {
        Honk.VerificationKey memory vk = Honk.VerificationKey({
            circuitSize: uint256(16384),
            logCircuitSize: uint256(14),
            publicInputsSize: uint256(141),
            ql: Honk.G1Point({ 
               x: uint256(0x128921321372e280e11b59a2ecbb6bccad75d84467b8f156386bed4185092366),
               y: uint256(0x0b3889285478b48addd38a2ce05394219668d2bf35b58dd9ab33a8fd903f0a01)
            }),
            qr: Honk.G1Point({ 
               x: uint256(0x07b09c5a350c58ffc90b8ebf857d8b9d58370cad439d8e5449188693e886c1ad),
               y: uint256(0x18fd29067e40f52d98b0bf33c84e7017947da6feb2f5ed847266a548cc5af84e)
            }),
            qo: Honk.G1Point({ 
               x: uint256(0x04bb48113b91768b441687fe2727e9604ecb50c0e786451943b3d286b300da21),
               y: uint256(0x30459168d560b208f28dcfdcbedc0c5d5823f250a2e5c6ac905b9dcd66083cf3)
            }),
            q4: Honk.G1Point({ 
               x: uint256(0x211731c87a16a01a344e0d01393d5dd1a9e1e3edf03245dd2721e5bbf5fdab60),
               y: uint256(0x117185fe7cc1bf1d5b9dbc8c6670b55f7e28875669e4233e481a2b7faefc8e11)
            }),
            qm: Honk.G1Point({ 
               x: uint256(0x20677fc81b4cc6ed83918eab0c1302e0152d2f975c63af584f858494d9684700),
               y: uint256(0x2c30e14047d6eaca7c1983402cf76c08370e5e03568f2e2707435218e7ef5f93)
            }),
            qc: Honk.G1Point({ 
               x: uint256(0x1ed7ff0ba7f8901dc0e22798e36cc9ce65d33769847df466d6be0e078bd824fe),
               y: uint256(0x24cc7e1334c0c056891a5c5bd47fe1c261025b6c2424fc3269e5eea31b966df9)
            }),
            qLookup: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qArith: Honk.G1Point({ 
               x: uint256(0x2d0eede10b4640a726f98b02c9dec1ba6b2ea609efab380191a98cfb19ede9ac),
               y: uint256(0x156712cb5d59abd789cf268e1e977e480c5d36804b937f31aa16bc33d644ac5b)
            }),
            qDeltaRange: Honk.G1Point({ 
               x: uint256(0x19ae9d2ebece6f076a9be4c4b4a6ff931f08b97eacc78565bf65488919d7689b),
               y: uint256(0x026347ed24bac9d1d3028278746da628cc0783fa097eba0228d1463cc6ab327a)
            }),
            qElliptic: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qMemory: Honk.G1Point({ 
               x: uint256(0x0f4e2544dd21e3a44f14257944f76b8a3bbf5862ed82c877dcaf7463a4424ff8),
               y: uint256(0x15c28a9f9abfc9b144f00b526091b056f469c8dc194267d18293da487ea0de9e)
            }),
            qNnf: Honk.G1Point({ 
               x: uint256(0x0000000000000000000000000000000000000000000000000000000000000000),
               y: uint256(0x0000000000000000000000000000000000000000000000000000000000000000)
            }),
            qPoseidon2External: Honk.G1Point({ 
               x: uint256(0x1795ac1ef2aeece00dc5077f23b058cc09cf2b2b040aefefe05da20d80405c22),
               y: uint256(0x18905e93213c016c5be281f736d7d81aa3d28c03a1dc7a68251601fab0da12aa)
            }),
            qPoseidon2Internal: Honk.G1Point({ 
               x: uint256(0x15801511ad7becc2c6cecf08dd18cc2692b1d53bfd8ae0db0fe14c9d27ac653d),
               y: uint256(0x078a1efe1b207387095abb7e6520e81c1c1360e53453c8d1a909405996afc549)
            }),
            s1: Honk.G1Point({ 
               x: uint256(0x071223730ba3429cd4ed9562a095801faffbe9457f5921bdf3244aedb9f8eecb),
               y: uint256(0x280945a8e5d89380682b0e2fc99b4039a4bca8fb3ae866f6d53d733fb4bfcb01)
            }),
            s2: Honk.G1Point({ 
               x: uint256(0x27364e371881282d251376fa2dd793da5983bc4b8fbeed648c2c7a2a88a21c2a),
               y: uint256(0x062d44eeb4d0d85f8fe69f779ea79cadd21d6620bb0920e98e5ec47a5b859e5a)
            }),
            s3: Honk.G1Point({ 
               x: uint256(0x2e1c3f6fa6a36e0b8d5a8d8951a91aba9a9753e93ca30c97a1644517aeada5a5),
               y: uint256(0x0bcf95981305f11b610547ac99c14c8a39a7244152db605ae9d598e1a10963c8)
            }),
            s4: Honk.G1Point({ 
               x: uint256(0x0787e1dc7282aa3c6696bccf0122fc5a37f080d57397b22e2e68c290935289aa),
               y: uint256(0x2dca592e4113b6d3f9938f004727f1440ebb8ec6dc96003e3952b92410763b76)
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
               x: uint256(0x01cb87a3451d6886e666ba01a0cb17ded1e5e39b7846682a1987747a0af6a304),
               y: uint256(0x02b01a0523b3654a79dc9f7d5429a06374120da7d633560ee3bff43f4b2c61c0)
            }),
            id2: Honk.G1Point({ 
               x: uint256(0x0f5fa3ec0c6cee21d23e17019b6926ce937a8d06249358e660e53c6c71c99c0e),
               y: uint256(0x11b1f7deaf3a2681dbc7e18e8adc32c0b0828a8e0ea676730b7e4f20701731d4)
            }),
            id3: Honk.G1Point({ 
               x: uint256(0x1253d93cd25d4d10e7a56db771d2a6114ccf2f47d67fcb9af5f44c5250ca13ed),
               y: uint256(0x014a83dac0c66e1722bb9f1fb8a35be230c0ddfce20508d98e63c791450f4458)
            }),
            id4: Honk.G1Point({ 
               x: uint256(0x1cafc3ba8cd525e1b56b4a9de006ebcbc10661829d02851b11d0ab3caa6023f6),
               y: uint256(0x003d41de2a535071753e210c0204e72f08fbff4d0c7cd9b9b47fcfe24737f901)
            }),
            lagrangeFirst: Honk.G1Point({ 
               x: uint256(0x2a56ce41f6b0be13b9c26747621b821eee81b23a887f299049b14c11e98460d6),
               y: uint256(0x1aa98f2de3ddda547d8f6de4e725ded5827d6338c78656c0d12ca1aea6ef2c7c)
            }),
            lagrangeLast: Honk.G1Point({ 
               x: uint256(0x13fb78df9e7a7cf2167b6cd75a66a02201fefdb2abb49c6545609cfa58ce76a2),
               y: uint256(0x03e4751b68fa133a3d52b15aca239f265c37e5c8b7028216863cbc966a0221cb)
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
