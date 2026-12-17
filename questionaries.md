I am reviewing the AgriMarket agricultural marketplace project for my university seminar titled **“T23 – Ethical and Regulatory Considerations in Handling Sensitive Data.”**

I want you to conduct a detailed code investigation of the **frontend location permission, informed consent, GPS tracking, and consent withdrawal mechanisms**.

Please inspect the entire frontend source code, not just one file.

### 1. Find relevant files
Search for code involving:
- `consentGranted`
- `locationConsentGranted`
- `navigator.geolocation`
- `getCurrentPosition`
- `watchPosition`
- `/api/location/share`
- Location sharing or GPS tracking
- Consent acceptance, refusal, revocation, or withdrawal

List the relevant file paths and explain what each file does.

### 2. Investigate informed consent
Determine:
- Does the application explain why location data is collected before requesting permission?
- Does it explain what location information is collected and who can access it?
- Does the user actively agree before location collection begins?
- Is consent optional?
- Can users refuse consent without losing unrelated application features?
- Is consent recorded with a timestamp and purpose?

### 3. Investigate location tracking
Determine:
- When does GPS tracking start?
- Does tracking continue in the background?
- Is `watchPosition()` used?
- Are location coordinates sent repeatedly to the backend?
- Does tracking stop when the user logs out?
- Does tracking stop when the user closes the relevant page?
- Are location updates restricted to delivery workers or available to other roles?

### 4. Investigate consent withdrawal
Determine:
- Can users withdraw location consent?
- Is there a visible button or setting to stop sharing?
- Does withdrawing consent stop GPS tracking?
- Does the frontend notify the backend that consent has been withdrawn?
- Are previously collected location records handled appropriately?
- Can location sharing restart without obtaining consent again?

### 5. Compare frontend and backend
Compare the frontend implementation with the backend location-sharing controller and Prisma schema.

Pay particular attention to:
- `UserLocationRecord.consentGranted`
- `UserLocationRecord.consentPurpose`
- `UserLocationRecord.consentVersion`
- `UserLocationRecord.isRevoked`
- `UserLocationRecord.revokedAt`
- `DeliveryWorkerProfile.locationConsentGranted`

Identify inconsistencies between frontend and backend consent handling.

### 6. Report findings
Create a table with these columns:

| No. | Finding | File and line number | Evidence from code | Risk | Recommendation |
|---|---|---|---|---|---|

Classify each finding as:
- Implemented correctly
- Partially implemented
- Missing
- Requires further investigation

Do not assume a feature is missing simply because you cannot find it in one file. Search the whole project first.

### 7. Important instructions
- Do not modify any source code.
- Do not invent functionality or test results.
- Do not claim that a vulnerability is confirmed without sufficient code evidence.
- Include exact file paths and line numbers.
- Explain findings in simple academic English.
- Separate actual code evidence from recommendations.
- Finish with a short conclusion explaining whether AgriMarket has adequate frontend location-consent and withdrawal controls.

This investigation is for an academic security, privacy, and regulatory assessment, not an authorized penetration test.