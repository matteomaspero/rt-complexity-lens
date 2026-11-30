"""Unit tests for aperture centroid BEV and absolute IEC 61217 patient coordinates."""

import math
import pytest

from rtplan_complexity.centroid import (
    bev_point_to_patient,
    calculate_aperture_centroid_bev,
    calculate_beam_mean_centroid,
    calculate_control_point_centroid,
    centroid_distance_3d,
    check_frame_of_reference,
    iec_support_to_patient,
    patient_to_iec_support,
)
from rtplan_complexity.conformality import project_patient_point_to_bev
from rtplan_complexity.types import (
    ControlPoint,
    ControlPointMetrics,
    JawPositions,
    MLCLeafPositions,
)


def test_symmetric_field_centroid_is_zero():
    c = calculate_aperture_centroid_bev(
        MLCLeafPositions(bank_a=[-20.0, -20.0], bank_b=[20.0, 20.0]),
        [10.0, 10.0],
        JawPositions(x1=-50.0, x2=50.0, y1=-10.0, y2=10.0),
        [-10.0, 0.0, 10.0],
    )
    assert c == pytest.approx((0.0, 0.0), abs=1e-9)


def test_asymmetric_offset_and_jaw_clipping():
    c = calculate_aperture_centroid_bev(
        MLCLeafPositions(bank_a=[0.0, 10.0], bank_b=[20.0, 50.0]),
        [10.0, 10.0],
        JawPositions(x1=-100.0, x2=100.0, y1=-10.0, y2=10.0),
        [-10.0, 0.0, 10.0],
    )
    assert c == pytest.approx((14000.0 / 600.0, 1000.0 / 600.0), abs=1e-6)

    clipped = calculate_aperture_centroid_bev(
        MLCLeafPositions(bank_a=[-30.0], bank_b=[30.0]),
        [40.0],
        JawPositions(x1=0.0, x2=20.0, y1=-10.0, y2=0.0),
        [-20.0, 20.0],
    )
    assert clipped == pytest.approx((10.0, -5.0), abs=1e-9)


def test_closed_aperture_returns_none():
    c = calculate_aperture_centroid_bev(
        MLCLeafPositions(bank_a=[5.0], bank_b=[5.0]),
        [10.0],
        JawPositions(x1=-50.0, x2=50.0, y1=-10.0, y2=10.0),
        [-5.0, 5.0],
    )
    assert c is None


def test_gantry_90_and_couch_90_and_ffs():
    p_g90 = bev_point_to_patient((15.0, 20.0), gantry_angle=90.0, patient_position="HFS")
    assert p_g90 == pytest.approx((0.0, 15.0, 20.0), abs=1e-9)

    p_c90 = bev_point_to_patient(
        (10.0, 0.0), gantry_angle=0.0, patient_support_angle=90.0, patient_position="HFS"
    )
    assert p_c90 == pytest.approx((0.0, 0.0, -10.0), abs=1e-9)

    p_ffs = bev_point_to_patient((12.0, 25.0), gantry_angle=0.0, patient_position="FFS")
    assert p_ffs == pytest.approx((-12.0, 0.0, -25.0), abs=1e-9)


@pytest.mark.parametrize("pos", ["HFS", "HFP", "FFS", "FFP", "HFDR", "HFDL", "FFDR", "FFDL"])
def test_round_trip_with_project_patient_point_to_bev(pos):
    iec = patient_to_iec_support(7.0, -11.0, 19.0, pos)
    assert iec_support_to_patient(*iec, pos) == pytest.approx((7.0, -11.0, 19.0), abs=1e-9)

    iso = (15.0, -40.0, 80.0)
    pat = bev_point_to_patient(
        (14.5, -22.25),
        gantry_angle=63.0,
        collimator_angle=27.0,
        patient_support_angle=35.0,
        isocenter=iso,
        patient_position=pos,
    )
    bev_back = project_patient_point_to_bev(
        pat,
        gantry_angle=63.0,
        collimator_angle=27.0,
        patient_support_angle=35.0,
        isocenter=iso,
        patient_position=pos,
    )
    assert bev_back == pytest.approx((14.5, -22.25), abs=1e-6)


def test_frame_of_reference_and_mean():
    assert check_frame_of_reference("1.2.3", "1.2.3").status == "match"
    assert check_frame_of_reference("1.2.3", "1.2.4").status == "mismatch"
    assert check_frame_of_reference("1.2.3", None).status == "missing"
    assert centroid_distance_3d((1, 2, 3), (4, 6, 3)) == pytest.approx(5.0)

    cp = ControlPoint(
        index=0,
        gantry_angle=0.0,
        gantry_rotation_direction="NONE",
        beam_limiting_device_angle=0.0,
        cumulative_meterset_weight=1.0,
        mlc_positions=MLCLeafPositions(bank_a=[-10.0], bank_b=[10.0]),
        jaw_positions=JawPositions(x1=-20.0, x2=20.0, y1=-10.0, y2=10.0),
        isocenter_position=None,
    )
    bev, pat = calculate_control_point_centroid(cp, [20.0], [-10.0, 10.0], "HFS")
    assert bev == pytest.approx((0.0, 0.0))
    assert pat is None

    mean_bev, mean_pat = calculate_beam_mean_centroid([
        ControlPointMetrics(0, 1.0, 1.0, 100.0, 0.0, 0.25, centroid_bev=(0.0, 0.0), centroid_patient=(0.0, 0.0, 0.0)),
        ControlPointMetrics(1, 1.0, 1.0, 100.0, 0.0, 0.75, centroid_bev=(20.0, 40.0), centroid_patient=(20.0, 0.0, 40.0)),
    ])
    assert mean_bev == pytest.approx((15.0, 30.0))
    assert mean_pat == pytest.approx((15.0, 0.0, 30.0))