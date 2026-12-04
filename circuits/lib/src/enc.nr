// Encryption of payment details to a public key on Grumpkin, Noir's embedded curve.
//
// The sender picks a one-time secret `eph` and publishes `eph * G`. The shared secret with a
// key holder is `eph * PK = sk * (eph * G)`. Each message field is masked by adding a
// Poseidon2-derived pad, so anyone holding `sk` can remove the pad and nobody else can.
use crate::poseidon2;
use std::embedded_curve_ops::{EmbeddedCurvePoint, EmbeddedCurveScalar, fixed_base_scalar_mul, multi_scalar_mul};

/// Build a curve point from its affine coordinates.
pub fn point(xy: [Field; 2]) -> EmbeddedCurvePoint {
    EmbeddedCurvePoint::new(xy[0], xy[1])
}

/// `secret * G`.
pub fn public_key(secret: Field) -> [Field; 2] {
    let p = fixed_base_scalar_mul(EmbeddedCurveScalar::from_field(secret));
    [p.x, p.y]
}

/// The symmetric key shared between the holder of `secret` and the holder of `pk`.
pub fn shared_key(secret: Field, pk: [Field; 2]) -> Field {
    let s = multi_scalar_mul([point(pk)], [EmbeddedCurveScalar::from_field(secret)]);
    assert(!s.is_infinite(), "shared secret is the point at infinity");
    poseidon2::hash([s.x, s.y])
}

/// Mask message field number `index` under `key`.
pub fn mask(key: Field, index: Field, message: Field) -> Field {
    message + poseidon2::hash([key, index])
}
