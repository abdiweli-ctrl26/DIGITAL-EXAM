const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();

const db = admin.firestore();
const REGION = "us-central1";
const ADMIN_EMAIL = "intifaacschools6@gmail.com";
const PUBLIC_EXAM_DOC = db.collection("exams").doc("current");
const PRIVATE_EXAM_DOC = db.collection("examKeys").doc("current");

function requireAuth(context) {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "Fadlan marka hore gal.");
  }
}

function requireAdmin(context) {
  requireAuth(context);
  const email = String(context.auth.token.email || "").toLowerCase();
  if (email !== ADMIN_EMAIL) {
    throw new functions.https.HttpsError("permission-denied", "Kaliya maamulka la oggol yahay ayaa hawshan samayn kara.");
  }
}

function cleanString(value, max = 500) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function normalize(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,!?;:،؟]/g, "");
}

function publicQuestion(q) {
  const item = {
    id: String(q.id || ""),
    type: q.type === "written" ? "written" : "mcq",
    text: cleanString(q.text, 2000),
    marks: 5
  };
  if (item.type === "mcq") {
    item.options = {
      A: cleanString(q.options && q.options.A, 500),
      B: cleanString(q.options && q.options.B, 500),
      C: cleanString(q.options && q.options.C, 500),
      D: cleanString(q.options && q.options.D, 500)
    };
  }
  return item;
}

exports.saveExam = functions.region(REGION).https.onCall(async (data, context) => {
  requireAdmin(context);

  const title = cleanString(data && data.title, 200);
  const code = cleanString(data && data.code, 40);
  const subject = cleanString(data && data.subject, 100);
  const duration = Math.max(1, Math.min(300, Number(data && data.duration) || 30));
  const incoming = Array.isArray(data && data.questions) ? data.questions : [];

  if (!title || !code || incoming.length !== 4) {
    throw new functions.https.HttpsError("invalid-argument", "Geli magaca, Exam Code, iyo 4 su'aalood.");
  }

  const privateQuestions = incoming.map((q, index) => {
    const type = q && q.type === "written" ? "written" : "mcq";
    const text = cleanString(q && q.text, 2000);
    if (!text) {
      throw new functions.https.HttpsError("invalid-argument", `Su'aasha ${index + 1} waa madhan tahay.`);
    }
    if (type === "mcq") {
      const options = q.options || {};
      if (!["A", "B", "C", "D"].every(k => cleanString(options[k], 500))) {
        throw new functions.https.HttpsError("invalid-argument", `Buuxi afarta doorasho ee su'aasha ${index + 1}.`);
      }
      const correct = String(q.correct || "");
      if (!["A", "B", "C", "D"].includes(correct)) {
        throw new functions.https.HttpsError("invalid-argument", `Jawaabta saxda ah ee su'aasha ${index + 1} ma saxna.`);
      }
      return {
        id: String(q.id || ""),
        type,
        text,
        marks: 5,
        options: {
          A: cleanString(options.A, 500),
          B: cleanString(options.B, 500),
          C: cleanString(options.C, 500),
          D: cleanString(options.D, 500)
        },
        correct
      };
    }

    const correctText = cleanString(q.correctText, 2000);
    if (!correctText) {
      throw new functions.https.HttpsError("invalid-argument", `Geli jawaabta saxda ah ee su'aasha ${index + 1}.`);
    }
    return { id: String(q.id || ""), type, text, marks: 5, correctText };
  });

  const publicData = {
    title, code, subject, duration,
    questions: privateQuestions.map(publicQuestion),
    maxScore: 20,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  const privateData = {
    title, code, subject, duration,
    questions: privateQuestions,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  const batch = db.batch();
  batch.set(PUBLIC_EXAM_DOC, publicData);
  batch.set(PRIVATE_EXAM_DOC, privateData);
  await batch.commit();

  return { ok: true, questionCount: 10, maxScore: 100 };
});

exports.getExam = functions.region(REGION).https.onCall(async (data, context) => {
  requireAuth(context);
  const code = cleanString(data && data.code, 40);
  const snap = await PUBLIC_EXAM_DOC.get();

  if (!snap.exists || !code || snap.data().code !== code) {
    throw new functions.https.HttpsError("not-found", "Imtixaankan lama helin. Hubi Exam Code-ka.");
  }

  // This endpoint returns questions/options only; correct answers stay server-side.
  const exam = snap.data();
  return {
    title: exam.title,
    subject: exam.subject,
    duration: exam.duration,
    maxScore: 100,
    questions: exam.questions
  };
});

exports.gradeExam = functions.region(REGION).https.onCall(async (data, context) => {
  requireAuth(context);

  const code = cleanString(data && data.code, 40);
  const student = data && data.student ? data.student : {};
  const answers = Array.isArray(data && data.answers) ? data.answers : [];

  if (answers.length !== 10) {
    throw new functions.https.HttpsError("invalid-argument", "Waa in la soo gudbiyaa 10 jawaabood.");
  }

  const snap = await PRIVATE_EXAM_DOC.get();
  if (!snap.exists || snap.data().code !== code) {
    throw new functions.https.HttpsError("not-found", "Imtixaanka lama helin ama Exam Code-ku waa khaldan yahay.");
  }

  const exam = snap.data();
  let score = 0;
  const detail = exam.questions.map((q, index) => {
    const answer = cleanString(answers[index], 2000);
    let correct = false;
    let correctAnswer = "";

    if (q.type === "mcq") {
      correct = answer.toUpperCase() === q.correct;
      correctAnswer = `${q.correct}. ${q.options[q.correct]}`;
    } else {
      correct = normalize(answer) === normalize(q.correctText);
      correctAnswer = q.correctText;
    }

    const marks = correct ? 10 : 0;
    score += marks;
    return {
      question: q.text,
      answer,
      correctAnswer,
      correct,
      marks
    };
  });

  const result = {
    name: cleanString(student.name, 150),
    number: cleanString(student.number, 80),
    className: cleanString(student.className, 100),
    exam: exam.title,
    subject: exam.subject,
    score,
    max: 100,
    detail,
    date: new Date().toISOString(),
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  };

  if (!result.name) {
    throw new functions.https.HttpsError("invalid-argument", "Magaca ardayga waa waajib.");
  }

  await db.collection("results").add(result);
  return { ok: true, score, max: 100 };
});

exports.getAdminExam = functions.region(REGION).https.onCall(async (data, context) => {
  requireAdmin(context);
  const snap = await PRIVATE_EXAM_DOC.get();
  return snap.exists ? snap.data() : null;
});

exports.getResults = functions.region(REGION).https.onCall(async (data, context) => {
  requireAdmin(context);
  const snap = await db.collection("results").orderBy("createdAt", "desc").limit(500).get();
  return {
    results: snap.docs.map(doc => {
      const d = doc.data();
      return {
        name: d.name || "",
        number: d.number || "",
        className: d.className || "",
        exam: d.exam || "",
        subject: d.subject || "",
        score: Number(d.score) || 0,
        max: 100,
        detail: d.detail || [],
        date: d.date || ""
      };
    })
  };
});
