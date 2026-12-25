# ApplyOne Career Form Assistant

Candidate-controlled Chrome Manifest V3 extension source, not installed or published. There is no background worker, broad host permission, persistent storage, account sign-in, network service, or automated application submission.

## Review and fill

1. In ApplyOne, review a job and your saved profile. Explicitly approve export of your accurate basic contact fields for **that exact job**. The export expires in 10 minutes. Never send the export to a recruiter, other app, or support; it contains personal data.
2. Review this extension's source. To install manually on your own Chrome profile, open `chrome://extensions`, enable Developer mode, then choose **Load unpacked** and select this `browser-assist` folder. This step was not carried out by ApplyOne. Only `activeTab` and `scripting` are requested.
3. Visit the individual official Greenhouse or Lever employer listing from the application, open its full application form, and verify that employer permits autofill. Open the extension explicitly. Paste the export, then choose **Inspect current form**.
4. Review every field/value. Select the specific fields you agree to disclose, confirm the destination and employer permission, then click **Fill selected fields**. It rejects a different job, expired export, filled values and ambiguous/unsupported controls. Remaining controls and file upload are manual.
5. Check the actual employer page. Complete unanswered eligibility, visa, work authorization, compensation, assessment, legal consent, sign-in, CAPTCHA, uploads and all other custom questions yourself, then submit manually if appropriate. ApplyOne does not click submit, recover credentials, solve verification, or claim a receipt. Employer code can transmit data during ordinary input; that is why each fill requires your explicit approval.

## Payload v1

```json
{
  "version": 1,
  "provider": "GREENHOUSE",
  "jobUrl": "https://job-boards.greenhouse.io/example/jobs/123",
  "profile": {
    "firstName": "Fixture",
    "lastName": "Candidate",
    "fullName": "Fixture Candidate",
    "email": "fixture@example.test",
    "phone": "+1 555 0100"
  },
  "resume": {"fileName": "fictional-resume.pdf"},
  "expiresAt": "2026-12-24T00:00:00.000Z"
}
```

The date above is only an example, not a current usable token. Provider may be omitted and inferred from URL. `resume` is optional user-visible filename metadata only, never a binary or URL. No JWT, passwords, company account IDs, CV content, social links, free text, assessments or other form data is accepted. Explicit per-field review in the extension persists nowhere; the user holds the plaintext clipboard export until cleared. The assistant does not fill profile values that are absent or already have an existing field value. Unsupported host/route, atypical form actions, embedded frames, changed DOM, and unknown or ambiguous controls require manual handoff. Provider-specific exact IDs/names/labels are deliberately conservative; websites evolve and are **not guaranteed** compatible. Test and validate permission for each employer before enabling use.

## Local test instructions

Run `node --test core.test.cjs` for deterministic DOM-model tests. They exercise separate provider mappings, origin/route/expiry checks, restriction of field types, explicit selection, event dispatch, existing values, missing fields, ambiguous forms, duplicate fields, login/unsafe actions, and route changes mid-fill.

Run `node fixture-server.cjs` and visit only `http://127.0.0.1:4177/fixture.html` to manually exercise the same core against a real browser form with **fictional data only**. Choose Inspect then review the example values and click the explicitly labeled fictional test fill button. The fixture's form action is blocked by CSP; its submit listener prevents all submissions. The local fixture accepts only exact synthetic values, not real applicant contact information. It does not install or load the Chrome extension itself.

Verification performed on cloud: JS syntax and deterministic model tests, and local fixture HTTP/CSP smoke. Chromium executable was missing there; actual Chrome extension install, native popup behavior and live employer DOM were not tested. Dev's Mac was offline at packaging. No third-party request made, and no personal data, real submission, external credentials or real résumé included.
