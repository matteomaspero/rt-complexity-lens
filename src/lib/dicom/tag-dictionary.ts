export interface TagDictEntry {
  keyword: string;
  vr?: string;
  isIdentifier?: boolean;
}

const TAG_DICTIONARY: Record<string, TagDictEntry> = {
  // File Meta Information (0002)
  '0002,0000': { keyword: 'FileMetaInformationGroupLength', vr: 'UL' },
  '0002,0001': { keyword: 'FileMetaInformationVersion', vr: 'OB' },
  '0002,0002': { keyword: 'MediaStorageSOPClassUID', vr: 'UI' },
  '0002,0003': { keyword: 'MediaStorageSOPInstanceUID', vr: 'UI' },
  '0002,0010': { keyword: 'TransferSyntaxUID', vr: 'UI' },
  '0002,0012': { keyword: 'ImplementationClassUID', vr: 'UI' },
  '0002,0013': { keyword: 'ImplementationVersionName', vr: 'SH' },
  '0002,0016': { keyword: 'SourceApplicationEntityTitle', vr: 'AE' },

  // General SOP / Study / Series / Equipment (0008)
  '0008,0005': { keyword: 'SpecificCharacterSet', vr: 'CS' },
  '0008,0008': { keyword: 'ImageType', vr: 'CS' },
  '0008,0012': { keyword: 'InstanceCreationDate', vr: 'DA' },
  '0008,0013': { keyword: 'InstanceCreationTime', vr: 'TM' },
  '0008,0016': { keyword: 'SOPClassUID', vr: 'UI' },
  '0008,0018': { keyword: 'SOPInstanceUID', vr: 'UI' },
  '0008,0020': { keyword: 'StudyDate', vr: 'DA' },
  '0008,0021': { keyword: 'SeriesDate', vr: 'DA' },
  '0008,0030': { keyword: 'StudyTime', vr: 'TM' },
  '0008,0031': { keyword: 'SeriesTime', vr: 'TM' },
  '0008,0050': { keyword: 'AccessionNumber', vr: 'SH', isIdentifier: true },
  '0008,0060': { keyword: 'Modality', vr: 'CS' },
  '0008,0070': { keyword: 'Manufacturer', vr: 'LO' },
  '0008,0080': { keyword: 'InstitutionName', vr: 'LO' },
  '0008,0081': { keyword: 'InstitutionAddress', vr: 'ST', isIdentifier: true },
  '0008,0090': { keyword: 'ReferringPhysicianName', vr: 'PN', isIdentifier: true },
  '0008,1010': { keyword: 'StationName', vr: 'SH' },
  '0008,1030': { keyword: 'StudyDescription', vr: 'LO' },
  '0008,103E': { keyword: 'SeriesDescription', vr: 'LO' },
  '0008,1040': { keyword: 'InstitutionalDepartmentName', vr: 'LO' },
  '0008,1048': { keyword: 'PhysiciansOfRecord', vr: 'PN', isIdentifier: true },
  '0008,1050': { keyword: 'PerformingPhysicianName', vr: 'PN', isIdentifier: true },
  '0008,1070': { keyword: 'OperatorsName', vr: 'PN', isIdentifier: true },
  '0008,1090': { keyword: 'ManufacturerModelName', vr: 'LO' },
  '0008,1150': { keyword: 'ReferencedSOPClassUID', vr: 'UI' },
  '0008,1155': { keyword: 'ReferencedSOPInstanceUID', vr: 'UI' },

  // Patient (0010)
  '0010,0010': { keyword: 'PatientName', vr: 'PN', isIdentifier: true },
  '0010,0020': { keyword: 'PatientID', vr: 'LO', isIdentifier: true },
  '0010,0021': { keyword: 'IssuerOfPatientID', vr: 'LO', isIdentifier: true },
  '0010,0030': { keyword: 'PatientBirthDate', vr: 'DA', isIdentifier: true },
  '0010,0032': { keyword: 'PatientBirthTime', vr: 'TM', isIdentifier: true },
  '0010,0040': { keyword: 'PatientSex', vr: 'CS' },
  '0010,1000': { keyword: 'OtherPatientIDs', vr: 'LO', isIdentifier: true },
  '0010,1001': { keyword: 'OtherPatientNames', vr: 'PN', isIdentifier: true },
  '0010,1010': { keyword: 'PatientAge', vr: 'AS' },
  '0010,1020': { keyword: 'PatientSize', vr: 'DS' },
  '0010,1030': { keyword: 'PatientWeight', vr: 'DS' },
  '0010,1040': { keyword: 'PatientAddress', vr: 'LO', isIdentifier: true },
  '0010,4000': { keyword: 'PatientComments', vr: 'LT', isIdentifier: true },

  // Equipment & Frame of Reference (0018, 0020)
  '0018,1000': { keyword: 'DeviceSerialNumber', vr: 'LO' },
  '0018,1020': { keyword: 'SoftwareVersions', vr: 'LO' },
  '0018,1030': { keyword: 'ProtocolName', vr: 'LO' },
  '0018,5100': { keyword: 'PatientPosition', vr: 'CS' },
  '0020,000D': { keyword: 'StudyInstanceUID', vr: 'UI' },
  '0020,000E': { keyword: 'SeriesInstanceUID', vr: 'UI' },
  '0020,0010': { keyword: 'StudyID', vr: 'SH' },
  '0020,0011': { keyword: 'SeriesNumber', vr: 'IS' },
  '0020,0052': { keyword: 'FrameOfReferenceUID', vr: 'UI' },
  '0020,1040': { keyword: 'PositionReferenceIndicator', vr: 'LO' },

  // RT Fluence Mode (3002)
  '3002,0050': { keyword: 'PrimaryFluenceModeSequence', vr: 'SQ' },
  '3002,0051': { keyword: 'FluenceMode', vr: 'CS' },
  '3002,0052': { keyword: 'FluenceModeID', vr: 'SH' },

  // RT Structure Set (3006)
  '3006,0002': { keyword: 'StructureSetLabel', vr: 'SH' },
  '3006,0004': { keyword: 'StructureSetName', vr: 'LO' },
  '3006,0006': { keyword: 'StructureSetDescription', vr: 'ST' },
  '3006,0008': { keyword: 'StructureSetDate', vr: 'DA' },
  '3006,0009': { keyword: 'StructureSetTime', vr: 'TM' },
  '3006,0010': { keyword: 'ReferencedFrameOfReferenceSequence', vr: 'SQ' },
  '3006,0012': { keyword: 'RTReferencedStudySequence', vr: 'SQ' },
  '3006,0014': { keyword: 'RTReferencedSeriesSequence', vr: 'SQ' },
  '3006,0016': { keyword: 'ContourImageSequence', vr: 'SQ' },
  '3006,0020': { keyword: 'StructureSetROISequence', vr: 'SQ' },
  '3006,0022': { keyword: 'ROINumber', vr: 'IS' },
  '3006,0024': { keyword: 'ReferencedFrameOfReferenceUID', vr: 'UI' },
  '3006,0026': { keyword: 'ROIName', vr: 'LO' },
  '3006,0028': { keyword: 'ROIDescription', vr: 'ST' },
  '3006,0036': { keyword: 'ROIGenerationAlgorithm', vr: 'CS' },
  '3006,0039': { keyword: 'ROIContourSequence', vr: 'SQ' },
  '3006,002A': { keyword: 'ROIDisplayColor', vr: 'IS' },
  '3006,0040': { keyword: 'ContourSequence', vr: 'SQ' },
  '3006,0042': { keyword: 'ContourGeometricType', vr: 'CS' },
  '3006,0046': { keyword: 'NumberOfContourPoints', vr: 'IS' },
  '3006,0048': { keyword: 'ContourNumber', vr: 'IS' },
  '3006,0050': { keyword: 'ContourData', vr: 'DS' },
  '3006,0080': { keyword: 'RTROIObservationsSequence', vr: 'SQ' },
  '3006,0082': { keyword: 'ObservationNumber', vr: 'IS' },
  '3006,0084': { keyword: 'ReferencedROINumber', vr: 'IS' },
  '3006,00A4': { keyword: 'RTROIInterpretedType', vr: 'CS' },
  '3006,00A6': { keyword: 'ROIInterpreter', vr: 'PN', isIdentifier: true },

  // RT Plan / Dose References / Tolerance / Fractions / Beams (300A)
  '300A,0002': { keyword: 'RTPlanLabel', vr: 'SH' },
  '300A,0003': { keyword: 'RTPlanName', vr: 'LO' },
  '300A,0004': { keyword: 'RTPlanDescription', vr: 'ST' },
  '300A,0006': { keyword: 'RTPlanDate', vr: 'DA' },
  '300A,0007': { keyword: 'RTPlanTime', vr: 'TM' },
  '300A,0009': { keyword: 'TreatmentProtocols', vr: 'LO' },
  '300A,000A': { keyword: 'PlanIntent', vr: 'CS' },
  '300A,000B': { keyword: 'TreatmentSites', vr: 'LO' },
  '300A,000C': { keyword: 'RTPlanGeometry', vr: 'CS' },
  '300A,000E': { keyword: 'PrescriptionDescription', vr: 'ST' },
  '300A,0010': { keyword: 'DoseReferenceSequence', vr: 'SQ' },
  '300A,0012': { keyword: 'DoseReferenceNumber', vr: 'IS' },
  '300A,0013': { keyword: 'DoseReferenceUID', vr: 'UI' },
  '300A,0014': { keyword: 'DoseReferenceStructureType', vr: 'CS' },
  '300A,0016': { keyword: 'DoseReferenceDescription', vr: 'LO' },
  '300A,0018': { keyword: 'DoseReferencePointCoordinates', vr: 'DS' },
  '300A,0020': { keyword: 'DoseReferenceType', vr: 'CS' },
  '300A,0023': { keyword: 'DeliveryMaximumDose', vr: 'DS' },
  '300A,0025': { keyword: 'TargetMinimumDose', vr: 'DS' },
  '300A,0026': { keyword: 'TargetPrescriptionDose', vr: 'DS' },
  '300A,0027': { keyword: 'TargetMaximumDose', vr: 'DS' },
  '300A,0040': { keyword: 'ToleranceTableSequence', vr: 'SQ' },
  '300A,0042': { keyword: 'ToleranceTableNumber', vr: 'IS' },
  '300A,0043': { keyword: 'ToleranceTableLabel', vr: 'SH' },
  '300A,0044': { keyword: 'GantryAngleTolerance', vr: 'DS' },
  '300A,0046': { keyword: 'BeamLimitingDeviceAngleTolerance', vr: 'DS' },
  '300A,0048': { keyword: 'BeamLimitingDeviceToleranceSequence', vr: 'SQ' },
  '300A,004A': { keyword: 'BeamLimitingDevicePositionTolerance', vr: 'DS' },
  '300A,004C': { keyword: 'PatientSupportAngleTolerance', vr: 'DS' },
  '300A,0051': { keyword: 'TableTopVerticalPositionTolerance', vr: 'DS' },
  '300A,0052': { keyword: 'TableTopLongitudinalPositionTolerance', vr: 'DS' },
  '300A,0053': { keyword: 'TableTopLateralPositionTolerance', vr: 'DS' },
  '300A,0070': { keyword: 'FractionGroupSequence', vr: 'SQ' },
  '300A,0071': { keyword: 'FractionGroupNumber', vr: 'IS' },
  '300A,0072': { keyword: 'FractionGroupDescription', vr: 'LO' },
  '300A,0078': { keyword: 'NumberOfFractionsPlanned', vr: 'IS' },
  '300A,0080': { keyword: 'NumberOfBeams', vr: 'IS' },
  '300A,0082': { keyword: 'BeamDoseSpecificationPoint', vr: 'DS' },
  '300A,0084': { keyword: 'BeamDose', vr: 'DS' },
  '300A,0086': { keyword: 'BeamMeterset', vr: 'DS' },
  '300A,00A0': { keyword: 'NumberOfBrachyApplicationSetups', vr: 'IS' },
  '300A,00B0': { keyword: 'BeamSequence', vr: 'SQ' },
  '300A,00B2': { keyword: 'TreatmentMachineName', vr: 'SH' },
  '300A,00B3': { keyword: 'PrimaryDosimeterUnit', vr: 'CS' },
  '300A,00B4': { keyword: 'SourceAxisDistance', vr: 'DS' },
  '300A,00B6': { keyword: 'BeamLimitingDeviceSequence', vr: 'SQ' },
  '300A,00B8': { keyword: 'RTBeamLimitingDeviceType', vr: 'CS' },
  '300A,00BA': { keyword: 'SourceToBeamLimitingDeviceDistance', vr: 'DS' },
  '300A,00BC': { keyword: 'NumberOfLeafJawPairs', vr: 'IS' },
  '300A,00BE': { keyword: 'LeafPositionBoundaries', vr: 'DS' },
  '300A,00C0': { keyword: 'BeamNumber', vr: 'IS' },
  '300A,00C2': { keyword: 'BeamName', vr: 'LO' },
  '300A,00C3': { keyword: 'BeamDescription', vr: 'ST' },
  '300A,00C4': { keyword: 'BeamType', vr: 'CS' },
  '300A,00C6': { keyword: 'RadiationType', vr: 'CS' },
  '300A,00C7': { keyword: 'HighDoseTechniqueType', vr: 'CS' },
  '300A,00CE': { keyword: 'TreatmentDeliveryType', vr: 'CS' },
  '300A,00D0': { keyword: 'NumberOfWedges', vr: 'IS' },
  '300A,00D1': { keyword: 'WedgeSequence', vr: 'SQ' },
  '300A,00E0': { keyword: 'NumberOfCompensators', vr: 'IS' },
  '300A,00ED': { keyword: 'NumberOfBoli', vr: 'IS' },
  '300A,00F0': { keyword: 'NumberOfBlocks', vr: 'IS' },
  '300A,010E': { keyword: 'FinalCumulativeMetersetWeight', vr: 'DS' },
  '300A,0110': { keyword: 'NumberOfControlPoints', vr: 'IS' },
  '300A,0111': { keyword: 'ControlPointSequence', vr: 'SQ' },
  '300A,0112': { keyword: 'ControlPointIndex', vr: 'IS' },
  '300A,0114': { keyword: 'NominalBeamEnergy', vr: 'DS' },
  '300A,0115': { keyword: 'DoseRateSet', vr: 'DS' },
  '300A,011A': { keyword: 'BeamLimitingDevicePositionSequence', vr: 'SQ' },
  '300A,011C': { keyword: 'LeafJawPositions', vr: 'DS' },
  '300A,011E': { keyword: 'GantryAngle', vr: 'DS' },
  '300A,011F': { keyword: 'GantryRotationDirection', vr: 'CS' },
  '300A,0120': { keyword: 'BeamLimitingDeviceAngle', vr: 'DS' },
  '300A,0121': { keyword: 'BeamLimitingDeviceRotationDirection', vr: 'CS' },
  '300A,0122': { keyword: 'PatientSupportAngle', vr: 'DS' },
  '300A,0123': { keyword: 'PatientSupportRotationDirection', vr: 'CS' },
  '300A,0125': { keyword: 'TableTopEccentricAngle', vr: 'DS' },
  '300A,0126': { keyword: 'TableTopEccentricRotationDirection', vr: 'CS' },
  '300A,0128': { keyword: 'TableTopVerticalPosition', vr: 'DS' },
  '300A,0129': { keyword: 'TableTopLongitudinalPosition', vr: 'DS' },
  '300A,012A': { keyword: 'TableTopLateralPosition', vr: 'DS' },
  '300A,012C': { keyword: 'IsocenterPosition', vr: 'DS' },
  '300A,012E': { keyword: 'SurfaceEntryPoint', vr: 'DS' },
  '300A,0130': { keyword: 'SourceToSurfaceDistance', vr: 'DS' },
  '300A,0134': { keyword: 'CumulativeMetersetWeight', vr: 'DS' },
  '300A,0140': { keyword: 'TableTopPitchAngle', vr: 'FL' },
  '300A,0142': { keyword: 'TableTopPitchRotationDirection', vr: 'CS' },
  '300A,0144': { keyword: 'TableTopRollAngle', vr: 'FL' },
  '300A,0146': { keyword: 'TableTopRollRotationDirection', vr: 'CS' },
  '300A,0180': { keyword: 'PatientSetupSequence', vr: 'SQ' },
  '300A,0182': { keyword: 'PatientSetupNumber', vr: 'IS' },
  '300A,03A2': { keyword: 'IonBeamSequence', vr: 'SQ' },

  // RT Relationship & Approval (300C, 300E)
  '300C,0002': { keyword: 'ReferencedRTPlanSequence', vr: 'SQ' },
  '300C,0004': { keyword: 'ReferencedBeamSequence', vr: 'SQ' },
  '300C,0006': { keyword: 'ReferencedBeamNumber', vr: 'IS' },
  '300C,0050': { keyword: 'ReferencedDoseReferenceSequence', vr: 'SQ' },
  '300C,0051': { keyword: 'ReferencedDoseReferenceNumber', vr: 'IS' },
  '300C,0060': { keyword: 'ReferencedStructureSetSequence', vr: 'SQ' },
  '300C,006A': { keyword: 'ReferencedPatientSetupNumber', vr: 'IS' },
  '300C,00A0': { keyword: 'ReferencedToleranceTableNumber', vr: 'IS' },
  '300E,0002': { keyword: 'ApprovalStatus', vr: 'CS' },
  '300E,0004': { keyword: 'ReviewDate', vr: 'DA' },
  '300E,0005': { keyword: 'ReviewTime', vr: 'TM' },
  '300E,0008': { keyword: 'ReviewerName', vr: 'PN', isIdentifier: true },
  '7FE0,0010': { keyword: 'PixelData', vr: 'OW' },
};

export function normalizeTagKey(rawTag: string): string {
  const cleaned = rawTag.replace(/^x/i, '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (cleaned.length !== 8) return rawTag.toUpperCase();
  return `${cleaned.slice(0, 4)},${cleaned.slice(4, 8)}`;
}

export function formatTagHex(tagKey: string): string {
  return `(${tagKey})`;
}

export function isPrivateTag(tagKey: string): boolean {
  const groupHex = tagKey.slice(0, 4);
  const group = parseInt(groupHex, 16);
  return Number.isFinite(group) && group % 2 === 1;
}

export function lookupTag(tagKey: string): {
  keyword: string;
  vr?: string;
  isIdentifier: boolean;
  isPrivate: boolean;
} {
  const entry = TAG_DICTIONARY[tagKey];
  if (entry) {
    return {
      keyword: entry.keyword,
      vr: entry.vr,
      isIdentifier: Boolean(entry.isIdentifier),
      isPrivate: false,
    };
  }
  const priv = isPrivateTag(tagKey);
  return {
    keyword: priv ? 'Private Tag' : 'Unknown Tag',
    isIdentifier: false,
    isPrivate: priv,
  };
}