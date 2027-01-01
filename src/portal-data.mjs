// Entirely fictional records. No patient or real payer identifiers.
const record=(id,workspace,kind,status,balance,extra={})=>Object.freeze({id,workspace,kind,status,balance,synthetic:true,...extra});
export const PORTAL_RECORDS=Object.freeze([
 record('SIM-101','Demo Practice A','claim','unsubmitted',1800,{filingDeadline:'2027-01-02',diagnosisPresent:true,signaturePresent:true}),
 record('SIM-102','Demo Practice A','authorization','expiring',0,{authorizationEnd:'2027-01-03'}),
 record('SIM-103','Demo Practice A','claim','rejected',200,{rejectionReason:'diagnosis_missing',diagnosisPresent:false,signaturePresent:true}),
 record('SIM-104','Demo Practice A','claim','rejected',450,{rejectionReason:'diagnosis_missing',diagnosisPresent:false,signaturePresent:true}),
 record('SIM-105','Demo Practice A','claim','rejected',300,{rejectionReason:'diagnosis_missing',diagnosisPresent:false,signaturePresent:true}),
 record('SIM-106','Demo Practice A','claim','denied',740,{appealDeadline:'2027-01-08',denialReason:'authorization_unverified'}),
 record('SIM-107','Demo Practice A','claim','outstanding',180,{ageDays:42}),
 record('SIM-108','Demo Practice B','appointment','coverage_unverified',0,{appointmentDate:'2027-01-04'}),
 record('SIM-109','Demo Practice B','payment','unmatched',360,{paymentReference:'DEMO-EFT-01'}),
 record('SIM-110','Demo Practice B','claim','unsubmitted',155,{diagnosisPresent:true,signaturePresent:false}),
 record('SIM-111','Demo Practice B','claim','paid',0),
 record('SIM-112','Demo Practice B','claim','rejected',145,{rejectionReason:'diagnosis_missing',diagnosisPresent:false,signaturePresent:true})
]);
