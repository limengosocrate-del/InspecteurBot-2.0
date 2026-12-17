/* ==========================================================================
   INSPECTEURBOT RDC - ACADÉMIE IGT
   Moteur d'examen de passage : répartition pédagogique par domaine.
   50 % Code du Travail, 20 % fiches métier, 30 % autres acquis.
   ========================================================================== */

class ExaminationEngine {
  constructor() {
    this.currentExamSession = null;
    this.formTopics = {
      F01: { title: "Contrôle de la main-d'œuvre", topics: [
        "Déclaration d’établissement de l’entreprise",
        "Règlement d’entreprise",
        "Convention collective applicable",
        "Horaire officiel de travail",
        "Classification générale des emplois",
        "Feuilles de paie des trois derniers mois",
        "Bilan social de l’établissement"
      ]},
      F02: { title: "Contrôle de la main-d’œuvre étrangère", topics: [
        "Contrat de travail de l’expatrié visé par l’ONEM",
        "Procès-verbal de la CNEE",
        "Note de perception de la DGRAD",
        "Preuve de paiement de la carte de travail",
        "Preuve d’immatriculation à la CNSS",
        "Preuves de paiement des cotisations sociales et fiscales",
        "Décompte de rémunération du travailleur étranger"
      ]},
      F03: { title: "Hygiène et santé au travail", topics: [
        "Assurance maladie des travailleurs",
        "Convention médicale applicable",
        "Installations sanitaires de l’établissement",
        "Vestiaires séparés pour les travailleurs et travailleuses",
        "Boîte de secours disponible et entretenue",
        "Comité d’hygiène, de sécurité et d’embellissement",
        "Registre des accidents et rapports annuels d’activités"
      ]},
      F04: { title: "Sécurité technique BTP", topics: ["Protection contre les chutes et harnais", "État des échafaudages et balisage du chantier"] },
      F05: { title: "Sécurité dans les mines", topics: ["Ventilation et détection des gaz", "Étayage et stabilité des galeries"] },
      F06: { title: "Entreprises à hauts risques", topics: ["Fiches de données de sécurité des produits", "Plan d’urgence et procédures de secours"] },
      F07: { title: "Protection sociale", topics: ["Affiliation des travailleurs à la CNSS", "Déclarations et cotisations sociales à jour"] },
      S01: { title: "Visite spéciale", topics: ["Objet précis de la plainte et éléments de preuve"] },
      S02: { title: "Contre-enquête", topics: ["Nouveaux éléments vérifiables et confrontation des versions"] },
      S03: { title: "Administration et finance", topics: ["Livre de paie et justificatifs des retenues et versements"] }
    };
    this.levelContexts = {
      1: "Lors d’une première visite d’initiation dans une entreprise",
      2: "Pendant l’examen administratif d’un dossier d’établissement",
      3: "Au cours d’un contrôle de conformité sur le terrain",
      4: "Lors de l’analyse approfondie d’une situation irrégulière",
      5: "Dans le cadre de la supervision d’une équipe de contrôle",
      6: "Au cours d’un audit provincial et de l’évaluation des pratiques",
      7: "Dans le cadre d’une évaluation nationale de la conformité et du pilotage IGT"
    };
  }

  shuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  buildFormQuestionPool(level) {
    const allocation = [
      ["F01", 21], ["F02", 21], ["F03", 21], ["F04", 6], ["F05", 6],
      ["F06", 6], ["F07", 6], ["S01", 1], ["S02", 1], ["S03", 1]
    ];
    const distractors = Object.entries(this.formTopics).flatMap(([code, data]) =>
      data.topics.map(topic => ({ code, topic }))
    );
    const context = this.levelContexts[level] || this.levelContexts[1];
    const questions = [];

    allocation.forEach(([code, count]) => {
      const form = this.formTopics[code];
      const topics = form.topics;
      for (let i = 0; i < count; i++) {
        const correctTopic = topics[i % topics.length];
        const wrong = this.shuffle(distractors.filter(item => item.topic !== correctTopic && item.code !== code))
          .slice(0, 3).map(item => item.topic);
        const answers = this.shuffle([correctTopic, ...wrong]);
        const correctIndex = answers.indexOf(correctTopic);
        questions.push({
          id: "FORM-" + level + "-" + code + "-" + String(i + 1).padStart(2, "0"),
          niveau: level,
          source: "EXAMEN",
          examDomain: "FICHES_CONTROLE",
          ficheCode: code,
          categorie: code + " — " + form.title,
          module: "Fiche de contrôle " + code,
          difficulte: level <= 2 ? "Moyen" : level <= 4 ? "Professionnel" : "Expert",
          type: "CAS_PRATIQUE",
          question: (i % 3 === 0
            ? context + ", en utilisant la fiche "
            : i % 3 === 1
              ? "Dans un contrôle approfondi, à partir de la fiche "
              : "Pour documenter correctement les constatations, avec la fiche ") +
            code + " (« " + form.title + " »), quel élément précis faut-il vérifier ?",

          choix: answers.map((texte, index) => ({ id: String(index), texte })),
          bonne: [String(correctIndex)],
          explication: "La fiche " + code + " sert à vérifier ce point de contrôle : " + correctTopic +
            ". L’agent doit examiner les pièces et les constatations réelles, puis consigner les résultats.",
          reference: "Référentiel métier des fiches de contrôle IGT — " + code,
          piege: false
        });
      }
    });
    return questions;
  }

  isLabourCodeQuestion(q) {
    const category = String(q.categorie || q.category || "").toLowerCase();
    const module = String(q.module || "").toLowerCase();
    const reference = String(q.reference || "").toLowerCase();
    const article = String(q.article || "").toLowerCase();
    const question = String(q.question || "").toLowerCase();
    return /code du travail|infractions code du travail/.test(category + " " + module + " " + reference) ||
      /code du travail|\barticles?\s*\d+|\bart\.\s*\d+/.test(article + " " + question) ||
      /code du travail/.test(reference);
  }

  pickFromPool(pool, count, seenIds) {
    // Les questions déjà vues lors d'anciens examens peuvent être réutilisées
    // uniquement au début d'un nouveau cycle. Aucune répétition n'est possible
    // à l'intérieur de la session en cours.
    const uniquePool = Array.from(new Map(pool.map(q => [String(q.id), q])).values());
    if (uniquePool.length < count) return null;

    let unseen = this.shuffle(uniquePool.filter(q => !seenIds.has(String(q.id))));
    let reset = false;
    if (unseen.length < count) {
      // Épuisement du stock inédit de cette catégorie : réinitialiser uniquement
      // les identifiants de cette banque, sans toucher aux autres catégories.
      uniquePool.forEach(q => seenIds.delete(String(q.id)));
      unseen = this.shuffle(uniquePool);
      reset = true;
    }
    if (unseen.length < count) return null;
    return { selected: unseen.slice(0, count), reset };
  }

  startExam(questionBank, profile, targetLevel = 1) {
    const levelInfo = window.niveauEngine.getLevelInfo(targetLevel);
    const levelBank = Array.from(new Map(questionBank.filter(q =>
      q && Number(q.niveau) === Number(targetLevel) &&
      q.id != null && q.question && Array.isArray(q.choix) && Array.isArray(q.bonne)
    ).map(q => [String(q.id), q])).values());

    // Les questions d'examen existantes ET celles de formation alimentent les domaines.
    const codePool = levelBank.filter(q => this.isLabourCodeQuestion(q));
    const formPool = this.buildFormQuestionPool(Number(targetLevel));
    const formIds = new Set(formPool.map(q => String(q.id)));
    const otherPool = levelBank.filter(q => !this.isLabourCodeQuestion(q) && !formIds.has(String(q.id)));

    const total = Number(levelInfo.examReq);
    const codeCount = Math.round(total * 0.50);
    const formCount = Math.round(total * 0.20);
    const otherCount = total - codeCount - formCount;

    if (codePool.length < codeCount || formPool.length < formCount || otherPool.length < otherCount) {
      this.lastShortage = {
        niveau: targetLevel, required: total,
        code: { available: codePool.length, required: codeCount },
        fiches: { available: formPool.length, required: formCount },
        autres: { available: otherPool.length, required: otherCount }
      };
      console.warn("Banque d'examen insuffisante pour respecter la répartition", this.lastShortage);
      return null;
    }

    profile.examQuestionCycles = profile.examQuestionCycles || {};
    const cycle = profile.examQuestionCycles[String(targetLevel)] || { cycle: 1, seenIds: [] };
    const seenIds = new Set((cycle.seenIds || []).map(String));

    const codePick = this.pickFromPool(codePool, codeCount, seenIds);
    const formPick = this.pickFromPool(formPool, formCount, seenIds);
    const otherPick = this.pickFromPool(otherPool, otherCount, seenIds);
    if (!codePick || !formPick || !otherPick) {
      this.lastShortage = {
        niveau: targetLevel, required: total,
        code: { available: codePool.filter(q => !seenIds.has(String(q.id))).length, required: codeCount },
        fiches: { available: formPool.filter(q => !seenIds.has(String(q.id))).length, required: formCount },
        autres: { available: otherPool.filter(q => !seenIds.has(String(q.id))).length, required: otherCount },
        reason: "Questions inédites insuffisantes : aucune question déjà présentée ne sera réutilisée."
      };
      return null;
    }

    // Un nouveau cycle de catégorie n'est ouvert qu'en cas d'épuisement du stock inédit.
    // Les questions sélectionnées restent uniques au sein de cet examen.
    if (codePick.reset || formPick.reset || otherPick.reset) {
      cycle.cycle = Number(cycle.cycle || 1) + 1;
    }
    const selectedQuestions = [
      ...codePick.selected.map(q => ({ ...q, examDomain: "CODE_TRAVAIL" })),
      ...formPick.selected,
      ...otherPick.selected.map(q => ({ ...q, examDomain: "AUTRES" }))
    ];
    const shuffledQuestions = this.shuffle(selectedQuestions);
    // Réserver dès le démarrage toutes les questions présentées : quitter un examen
    // en cours ne doit pas permettre de retrouver exactement le même tirage.
    cycle.seenIds = Array.from(new Set([
      ...(cycle.seenIds || []).map(String),
      ...shuffledQuestions.map(q => String(q.id))
    ]));
    profile.examQuestionCycles[String(targetLevel)] = cycle;
    window.persistenceEngine.saveProfile(profile);

    this.currentExamSession = {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "exam-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      niveau: targetLevel,
      grade: levelInfo.grade,
      cycle: cycle.cycle,
      repartition: { code: codeCount, fiches: formCount, autres: otherCount },
      questions: shuffledQuestions.map(q => ({ ...q, source: "EXAMEN" })),
      currentIndex: 0,
      bonnes: 0,
      mauvaises: 0,
      startTime: new Date(),
      answers: []
    };
    return this.currentExamSession;
  }

  recordExamAnswer(choiceIds) {
    if (!this.currentExamSession) return null;
    const session = this.currentExamSession;
    const q = session.questions[session.currentIndex];
    const isCorrect = choiceIds.length === q.bonne.length && choiceIds.every(id => q.bonne.includes(id));

    if (isCorrect) session.bonnes++;
    else session.mauvaises++;

    session.answers.push({ qid: q.id, choiceIds, isCorrect });
    const profile = window.persistenceEngine.getProfile();
    profile.examQuestionCycles = profile.examQuestionCycles || {};
    const cycle = profile.examQuestionCycles[String(session.niveau)] || { cycle: session.cycle || 1, seenIds: [] };
    cycle.seenIds = Array.from(new Set([...(cycle.seenIds || []).map(String), String(q.id)]));
    profile.examQuestionCycles[String(session.niveau)] = cycle;
    window.persistenceEngine.saveProfile(profile);

    session.currentIndex++;
    if (Number(profile.examenVies ?? 5) <= 0) {
      session.viesEpuisees = true;
      return this.finalizeExam();
    }
    if (session.currentIndex >= session.questions.length) return this.finalizeExam();
    return { sessionOver: false, nextQuestion: session.questions[session.currentIndex] };
  }

  finalizeExam() {
    const session = this.currentExamSession;
    const total = session.questions.length;
    const scorePct = Math.round((session.bonnes / total) * 100);
    const isPassed = !session.viesEpuisees && scorePct >= 80;
    const endTime = new Date();
    const durationSec = Math.round((endTime - session.startTime) / 1000);

    const examResult = {
      type: "EXAMEN_PASSAGE", score: scorePct, reussi: isPassed,
      questions: total, reponsesTraitees: session.currentIndex,
      bonnes: session.bonnes, mauvaises: session.mauvaises,
      temps: durationSec, date: new Date().toISOString().split("T")[0],
      sessionId: session.id, cycle: session.cycle, niveau: session.niveau,
      grade: session.grade, repartition: session.repartition
    };

    const profile = window.persistenceEngine.getProfile();
    if (!profile.examens) profile.examens = [];
    profile.examens.unshift(examResult);
    if (profile.examens.length > 200) profile.examens.length = 200;

    const previousLevel = Number(profile.niveauActuel || 1);
    const unlocked = isPassed && previousLevel === Number(session.niveau)
      ? window.niveauEngine.unlockNextLevel(profile) : false;
    examResult.niveauDebloque = unlocked ? Number(profile.niveauActuel) : null;
    examResult.viesEpuisees = Boolean(session.viesEpuisees);
    examResult.reponsesTraitees = Number(session.currentIndex || 0);

    window.persistenceEngine.saveProfile(profile);
    if (window.interfaceEngine?.syncAcademyProgress) {
      window.interfaceEngine.syncAcademyProgress(profile).catch(err => console.warn("Progression de niveau non synchronisée:", err));
    }
    this.currentExamSession = null;
    return { sessionOver: true, result: examResult };
  }
}

window.examinationEngine = new ExaminationEngine();
