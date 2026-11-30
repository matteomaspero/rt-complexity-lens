"""
Aperture centroid calculation in BEV and absolute DICOM patient coordinates
(Python mirror of src/lib/dicom/aperture-centroid.ts).

Uses the same open-leaf and jaw clipping geometry as aperture area and
build_aperture_polygon, then maps the BEV centroid (mm at isocentre plane)
back to absolute DICOM patient coordinates (mm, LPS) via IEC 61217:
  MLC/Collimator -> Gantry -> Fixed room -> Patient Support (couch) -> Patient LPS + Isocentre.

Educational tool: geometry is not clinically validated.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import List, Optional, Sequence, Tuple

from .types import ControlPoint, ControlPointMetrics, JawPositions, MLCLeafPositions

Point2D = Tuple[float, float]
Point3D = Tuple[float, float, float]

VALID_PATIENT_POSITIONS = {
    "HFS", "HFP", "FFS", "FFP", "HFDR", "HFDL", "FFDR", "FFDL"
}


@dataclass
class FrameOfReferenceCheck:
    """Result of comparing two DICOM Frame of Reference UIDs (0020,0052)."""
    status: str  # 'match' | 'mismatch' | 'missing'
    uid_a: Optional[str] = None
    uid_b: Optional[str] = None


def normalize_patient_position(pos: Optional[str]) -> str:
    """Normalize DICOM PatientPosition (0018,5100), defaulting unknown/missing to HFS."""
    upper = (pos or "").strip().upper()
    return upper if upper in VALID_PATIENT_POSITIONS else "HFS"


def patient_to_iec_support(
    dx: float,
    dy: float,
    dz: float,
    patient_position: Optional[str] = None,
) -> Point3D:
    """Map relative DICOM patient LPS (dx, dy, dz) to IEC 61217 patient-support axes."""
    pos = normalize_patient_position(patient_position)
    if pos == "HFS":
        return (dx, dz, -dy)
    if pos == "HFP":
        return (-dx, dz, dy)
    if pos == "FFS":
        return (-dx, -dz, -dy)
    if pos == "FFP":
        return (dx, -dz, dy)
    if pos == "HFDR":
        return (dy, dz, dx)
    if pos == "HFDL":
        return (-dy, dz, -dx)
    if pos == "FFDR":
        return (-dy, -dz, dx)
    # FFDL
    return (dy, -dz, -dx)


def iec_support_to_patient(
    xs: float,
    ys: float,
    zs: float,
    patient_position: Optional[str] = None,
) -> Point3D:
    """Exact inverse of patient_to_iec_support."""
    pos = normalize_patient_position(patient_position)
    if pos == "HFS":
        return (xs, -zs, ys)
    if pos == "HFP":
        return (-xs, zs, ys)
    if pos == "FFS":
        return (-xs, -zs, -ys)
    if pos == "FFP":
        return (xs, zs, -ys)
    if pos == "HFDR":
        return (zs, xs, ys)
    if pos == "HFDL":
        return (-zs, -xs, ys)
    if pos == "FFDR":
        return (zs, -xs, -ys)
    # FFDL
    return (-zs, xs, -ys)


def _resolve_leaf_boundaries(
    n_pairs: int,
    leaf_widths: Sequence[float],
    leaf_boundaries: Optional[Sequence[float]] = None,
) -> List[float]:
    if leaf_boundaries and len(leaf_boundaries) == n_pairs + 1:
        return list(leaf_boundaries)
    widths = list(leaf_widths) if len(leaf_widths) == n_pairs else [5.0] * n_pairs
    total = sum(w or 5.0 for w in widths)
    bounds: List[float] = []
    y = -total / 2.0
    for i in range(n_pairs + 1):
        bounds.append(y)
        if i < n_pairs:
            y += widths[i] or 5.0
    return bounds


def calculate_aperture_centroid_bev(
    mlc_positions: MLCLeafPositions,
    leaf_widths: Sequence[float],
    jaw_positions: JawPositions,
    leaf_boundaries: Optional[Sequence[float]] = None,
    mlc_axis: str = "X",
) -> Optional[Point2D]:
    """Area-weighted centroid (x, y) in mm of the open aperture in the BEV/MLC plane."""
    bank_a = mlc_positions.bank_a
    bank_b = mlc_positions.bank_b
    n = min(len(bank_a), len(bank_b))
    if n == 0:
        return None

    bounds = _resolve_leaf_boundaries(n, leaf_widths, leaf_boundaries)
    axis = (mlc_axis or "X").upper()
    travel_jaw, stack_jaw = jaw_positions.axis_clip(axis)

    total_area = 0.0
    sum_x = 0.0
    sum_y = 0.0

    for i in range(n):
        s_low = max(bounds[i], stack_jaw[0]) if stack_jaw else bounds[i]
        s_high = min(bounds[i + 1], stack_jaw[1]) if stack_jaw else bounds[i + 1]
        ds = s_high - s_low
        if ds <= 0.0:
            continue

        a = max(bank_a[i], travel_jaw[0]) if travel_jaw else bank_a[i]
        b = min(bank_b[i], travel_jaw[1]) if travel_jaw else bank_b[i]
        dt = b - a
        if dt <= 0.0:
            continue

        area = dt * ds
        total_area += area
        travel_mid = (a + b) * 0.5
        stack_mid = (s_low + s_high) * 0.5
        if axis == "Y":
            sum_x += stack_mid * area
            sum_y += travel_mid * area
        else:
            sum_x += travel_mid * area
            sum_y += stack_mid * area

    if total_area <= 0.0:
        return None
    return (sum_x / total_area, sum_y / total_area)


def bev_point_to_patient(
    bev_point: Sequence[float],
    gantry_angle: float,
    collimator_angle: float = 0.0,
    patient_support_angle: float = 0.0,
    isocenter: Optional[Sequence[float]] = None,
    patient_position: Optional[str] = None,
) -> Point3D:
    """Map a BEV/MLC point (x, y) in the isocentre plane to absolute DICOM patient LPS (mm)."""
    xb, yb = float(bev_point[0]), float(bev_point[1])
    iso = isocenter or (0.0, 0.0, 0.0)

    # 1. Collimator -> Gantry
    theta = math.radians(collimator_angle or 0.0)
    cos_t = math.cos(theta)
    sin_t = math.sin(theta)
    xg = xb * cos_t - yb * sin_t
    yg = xb * sin_t + yb * cos_t

    # 2. Gantry -> IEC Fixed room
    g = math.radians(gantry_angle)
    cos_g = math.cos(g)
    sin_g = math.sin(g)
    xf = xg * cos_g
    yf = yg
    zf = -xg * sin_g

    # 3. Fixed room -> Patient Support (inverse couch rotation about vertical +Z_f)
    psi = math.radians(patient_support_angle or 0.0)
    cos_p = math.cos(psi)
    sin_p = math.sin(psi)
    xs = xf * cos_p + yf * sin_p
    ys = -xf * sin_p + yf * cos_p
    zs = zf

    # 4. IEC Patient Support -> DICOM Patient LPS + Isocentre
    dx, dy, dz = iec_support_to_patient(xs, ys, zs, patient_position)
    return (iso[0] + dx, iso[1] + dy, iso[2] + dz)


def calculate_control_point_centroid(
    cp: ControlPoint,
    leaf_widths: Sequence[float],
    leaf_boundaries: Optional[Sequence[float]] = None,
    patient_position: Optional[str] = None,
    mlc_axis: str = "X",
) -> Tuple[Optional[Point2D], Optional[Point3D]]:
    """Compute (centroid_bev, centroid_patient) for a control point."""
    centroid_bev = calculate_aperture_centroid_bev(
        cp.mlc_positions,
        leaf_widths,
        cp.jaw_positions,
        leaf_boundaries,
        mlc_axis,
    )
    if centroid_bev is None or cp.isocenter_position is None:
        return (centroid_bev, None)

    centroid_patient = bev_point_to_patient(
        centroid_bev,
        gantry_angle=cp.gantry_angle,
        collimator_angle=cp.beam_limiting_device_angle,
        patient_support_angle=cp.patient_support_angle or 0.0,
        isocenter=cp.isocenter_position,
        patient_position=patient_position,
    )
    return (centroid_bev, centroid_patient)


def calculate_beam_mean_centroid(
    control_point_metrics: Sequence[ControlPointMetrics],
) -> Tuple[Optional[Point2D], Optional[Point3D]]:
    """MU-weighted mean BEV and patient centroids across a beam's open control points."""
    w_bev = 0.0
    sx = sy = 0.0
    w_pat = 0.0
    px = py = pz = 0.0
    fallback_w = 1.0 / len(control_point_metrics) if control_point_metrics else 0.0

    for cpm in control_point_metrics:
        w = cpm.meterset_weight if cpm.meterset_weight > 1e-9 else fallback_w
        if cpm.centroid_bev is not None:
            w_bev += w
            sx += cpm.centroid_bev[0] * w
            sy += cpm.centroid_bev[1] * w
        if cpm.centroid_patient is not None:
            w_pat += w
            px += cpm.centroid_patient[0] * w
            py += cpm.centroid_patient[1] * w
            pz += cpm.centroid_patient[2] * w

    mean_bev = (sx / w_bev, sy / w_bev) if w_bev > 0.0 else None
    mean_pat = (px / w_pat, py / w_pat, pz / w_pat) if w_pat > 0.0 else None
    return (mean_bev, mean_pat)


def check_frame_of_reference(
    uid_a: Optional[str],
    uid_b: Optional[str],
) -> FrameOfReferenceCheck:
    """Check whether two DICOM objects share the same Frame of Reference UID (0020,0052)."""
    a = (uid_a or "").strip() or None
    b = (uid_b or "").strip() or None
    if not a or not b:
        return FrameOfReferenceCheck(status="missing", uid_a=a, uid_b=b)
    return FrameOfReferenceCheck(status="match" if a == b else "mismatch", uid_a=a, uid_b=b)


def centroid_distance_3d(
    a: Optional[Sequence[float]],
    b: Optional[Sequence[float]],
) -> Optional[float]:
    if a is None or b is None:
        return None
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)