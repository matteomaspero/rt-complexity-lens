"""Unit tests for Elekta Unity (ASYMX + MLCY) and Monaco (ASYMY + MLCX) jaw handling."""

import os
import tempfile
import pydicom
from pydicom.dataset import Dataset, FileDataset
from pydicom.sequence import Sequence

from rtplan_complexity.parser import parse_rtplan
from rtplan_complexity.metrics import calculate_plan_metrics
from rtplan_complexity.centroid import calculate_aperture_centroid_bev
from rtplan_complexity.types import JawPositions, MLCLeafPositions


def _write_synthetic_plan(tmp_path: str, beams: list) -> str:
    ds = FileDataset(tmp_path, {}, file_meta=Dataset(), preamble=b"\0" * 128)
    ds.file_meta.TransferSyntaxUID = pydicom.uid.ExplicitVRLittleEndian
    ds.SOPClassUID = "1.2.840.10008.5.1.4.1.1.481.5"
    ds.SOPInstanceUID = "1.2.3.4.5"
    ds.Modality = "RTPLAN"
    ds.RTPlanLabel = "SYNTH_UNITY"
    ds.BeamSequence = Sequence(beams)

    fg = Dataset()
    fg.FractionGroupNumber = 1
    fg.NumberOfFractionsPlanned = 5
    fg.NumberOfBeams = len(beams)
    rb = Dataset()
    rb.ReferencedBeamNumber = 1
    rb.BeamMeterset = 200.0
    fg.ReferencedBeamSequence = Sequence([rb])
    ds.FractionGroupSequence = Sequence([fg])
    ds.save_as(tmp_path, write_like_original=False)
    return tmp_path


def _make_bld(dev_type: str, num_pairs: int, bounds=None) -> Dataset:
    d = Dataset()
    d.RTBeamLimitingDeviceType = dev_type
    d.NumberOfLeafJawPairs = num_pairs
    if bounds is not None:
        d.LeafPositionBoundaries = bounds
    return d


def _make_bldp(dev_type: str, positions) -> Dataset:
    d = Dataset()
    d.RTBeamLimitingDeviceType = dev_type
    d.LeafJawPositions = positions
    return d


def test_unity_asymx_mlcy_parsing_and_metrics():
    beam = Dataset()
    beam.BeamNumber = 1
    beam.BeamName = "Unity_1"
    beam.BeamType = "STATIC"
    beam.RadiationType = "PHOTON"
    beam.SourceAxisDistance = 1435.0
    beam.NumberOfControlPoints = 3
    beam.FinalCumulativeMetersetWeight = 1.0
    beam.BeamLimitingDeviceSequence = Sequence([
        _make_bld("ASYMX", 1),
        _make_bld("MLCY", 6, [-60, -40, -20, 0, 20, 40, 60]),
    ])

    cp0 = Dataset()
    cp0.ControlPointIndex = 0
    cp0.GantryAngle = 205.0
    cp0.BeamLimitingDeviceAngle = 0.0
    cp0.CumulativeMetersetWeight = 0.0
    cp0.IsocenterPosition = [0.0, 0.0, 0.0]
    cp0.BeamLimitingDevicePositionSequence = Sequence([
        _make_bldp("ASYMX", [-47.8, 14.2]),
        _make_bldp("MLCY", [100, -60, -66, -40, 100, 100, 104, -10, -2, -20, 104, 104]),
    ])

    cp1 = Dataset()
    cp1.ControlPointIndex = 1
    cp1.CumulativeMetersetWeight = 0.5
    cp1.BeamLimitingDevicePositionSequence = Sequence([
        _make_bldp("MLCY", [100, -50, -60, -30, 100, 100, 104, -10, -5, -15, 104, 104]),
    ])

    cp2 = Dataset()
    cp2.ControlPointIndex = 2
    cp2.CumulativeMetersetWeight = 1.0
    cp2.BeamLimitingDevicePositionSequence = Sequence([
        _make_bldp("ASYMX", [-26.4, 14.2]),
        _make_bldp("MLCY", [100, -50, -60, -30, 100, 100, 104, -10, -5, -15, 104, 104]),
    ])
    beam.ControlPointSequence = Sequence([cp0, cp1, cp2])

    with tempfile.TemporaryDirectory() as td:
        path = _write_synthetic_plan(os.path.join(td, "unity.dcm"), [beam])
        plan = parse_rtplan(path)

    b = plan.beams[0]
    assert b.mlc_axis == "Y"
    assert b.control_points[0].jaw_positions.present_x is True
    assert b.control_points[0].jaw_positions.present_y is False
    assert b.control_points[0].jaw_positions.derived_y is True
    assert abs(b.control_points[0].jaw_positions.x1 - (-47.8)) < 1e-3
    assert abs(b.control_points[0].jaw_positions.x2 - 14.2) < 1e-3
    # CP1 inherits ASYMX
    assert b.control_points[1].jaw_positions.present_x is True
    assert abs(b.control_points[1].jaw_positions.x1 - (-47.8)) < 1e-3
    # CP2 narrows ASYMX and excludes parked leaves from derived Y
    assert abs(b.control_points[2].jaw_positions.x1 - (-26.4)) < 1e-3
    assert abs(b.control_points[2].jaw_positions.y1 - (-60.0)) < 1e-3
    assert abs(b.control_points[2].jaw_positions.y2 - (-5.0)) < 1e-3

    metrics = calculate_plan_metrics(plan)
    bm = metrics.beam_metrics[0]
    assert abs(bm.control_point_metrics[2].aperture_area - 1569.0) < 1e-2
    assert bm.BJAR is not None and 0 < bm.BJAR <= 1.0


def test_mlcy_centroid_axes():
    mlc = MLCLeafPositions(bank_a=[90, -30, -30, 90], bank_b=[100, 10, 10, 100])
    jaws = JawPositions(x1=-10, x2=20, y1=-30, y2=10, present_x=True, present_y=False, derived_y=True)
    c = calculate_aperture_centroid_bev(mlc, [20, 20, 20, 20], jaws, [-40, -20, 0, 20, 40], mlc_axis="Y")
    assert c is not None
    assert abs(c[0] - 5.0) < 1e-3
    assert abs(c[1] - (-10.0)) < 1e-3