INTIFAAC ONLINE EXAM — FIREBASE PROJECT FILES

1. Copy the contents of this folder into:
   C:\Users\pc\intifaac-exam

2. If Windows asks whether to replace public\index.html, choose Yes.
   The included index.html is the uploaded exam app; its design is preserved.

3. In Command Prompt, from C:\Users\pc\intifaac-exam, run:
   cd functions
   npm install
   cd ..
   firebase deploy --only functions,hosting,firestore:rules

IMPORTANT:
- The admin account email is fixed in functions/index.js as:
  intifaacschools6@gmail.com
- Create/enable that Email/Password account in Firebase Authentication.
- Enable Anonymous sign-in for students in Firebase Authentication.
- Cloud Functions deployment generally requires the Firebase project to be on the Blaze (pay-as-you-go) plan and a billing account. Check the Firebase Console billing page before deploying; do not continue if you do not have permission or do not want to enable billing.
- Firestore rules intentionally deny direct client access. Do not replace them with public read/write rules.
- The student callable endpoint receives only public questions/options. Correct answers are kept server-side and grading is performed by Cloud Functions.
