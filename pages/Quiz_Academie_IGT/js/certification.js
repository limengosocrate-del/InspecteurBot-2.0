/* ==========================================================================
   INSPECTEURBOT RDC — ACADÉMIE IGT
   Attestation de réussite intégrale du parcours pédagogique
   ========================================================================== */

const OFFICIAL_BADGES = [
  { id: "BADGE-1", title: "Inspecteur Débutant", minLevel: 1, icon: "🌱", desc: "A validé le premier niveau du parcours pédagogique." },
  { id: "BADGE-2", title: "Contrôleur Certifié", minLevel: 3, icon: "🔍", desc: "A progressé dans les contrôles et les fiches professionnelles." },
  { id: "BADGE-3", title: "Inspecteur Professionnel", minLevel: 4, icon: "⚖️", desc: "A validé les compétences d'enquête, de contrôle et de procédure." },
  { id: "BADGE-4", title: "Directeur", minLevel: 5, icon: "👔", desc: "A atteint le parcours de direction et de supervision." },
  { id: "BADGE-5", title: "Parcours intégral", minLevel: 7, icon: "🏅", desc: "A validé le dernier niveau du parcours pédagogique." }
];

class CertificationEngine {
  constructor() { this.badges = OFFICIAL_BADGES; }

  getValidatedExams(profile) {
    const exams = Array.isArray(profile?.examens) ? profile.examens : [];
    return Array.from({ length: 7 }, (_, index) => {
      const level = index + 1;
      return exams.filter(exam => exam &&
        exam.type === "EXAMEN_PASSAGE" &&
        Number(exam.niveau) === level &&
        exam.reussi === true &&
        Number(exam.score) >= 80 &&
        exam.viesEpuisees !== true &&
        typeof exam.sessionId === "string" &&
        exam.sessionId.trim().length > 0
      ).sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0))[0] || null;
    });
  }

  getCompletion(profile) {
    const validated = this.getValidatedExams(profile);
    const completed = validated.filter(Boolean).length;
    const scores = validated.filter(Boolean).map(exam => Number(exam.score) || 0);
    return {
      eligible: completed === 7 && Number(profile?.niveauActuel || 1) >= 7,
      completed, required: 7, exams: validated,
      averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0
    };
  }

  isEligible(profile) { return this.getCompletion(profile).eligible; }

  checkEarnedBadges(profile) {
    const earned = this.badges.filter(b => Number(profile?.niveauActuel || 1) >= b.minLevel);
    profile.badges = earned.map(b => b.id);
    window.persistenceEngine.saveProfile(profile);
    return earned;
  }

  getOrCreateCertificate(profile) {
    const completion = this.getCompletion(profile);
    if (!completion.eligible) return null;
    profile.certificats = Array.isArray(profile.certificats) ? profile.certificats : [];
    const userId = window.persistenceEngine.userId || null;
    const existing = profile.certificats.find(item =>
      item && item.type === "PARCOURS_INTEGRAL_IGT" && item.userId === userId
    );
    if (existing) return existing;

    const randomPart = (window.crypto?.randomUUID?.() || (Date.now() + "-" + Math.random().toString(36).slice(2)))
      .replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(-12);
    const certificate = {
      type: "PARCOURS_INTEGRAL_IGT",
      numero: "AIGT-" + new Date().getFullYear() + "-" + randomPart,
      userId,
      nomComplet: String(profile.userInfo?.nomComplet || "Agent IGT").trim(),
      matricule: String(profile.userInfo?.matricule || "").trim(),
      direction: String(profile.userInfo?.direction || "").trim(),
      antenne: String(profile.userInfo?.antenne || "").trim(),
      gradeFinal: "Inspecteur Général du Travail",
      niveauFinal: 7,
      moyenneExamens: completion.averageScore,
      dateAchevement: completion.exams[6]?.date || new Date().toISOString().slice(0, 10),
      dateDelivrance: new Date().toISOString(),
      scores: completion.exams.map((exam, index) => ({
        niveau: index + 1, score: Number(exam.score) || 0, date: exam.date || ""
      }))
    };
    profile.certificats.push(certificate);
    window.persistenceEngine.saveProfile(profile);
    return certificate;
  }

  escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  generateCertificateHTML(certificate) {
    const esc = value => this.escapeHTML(value);
    const issueDate = new Date(certificate.dateDelivrance).toLocaleDateString("fr-FR", {
      day: "numeric", month: "long", year: "numeric"
    });
    const completionDate = new Date(certificate.dateAchevement + "T12:00:00").toLocaleDateString("fr-FR", {
      day: "numeric", month: "long", year: "numeric"
    });
    const scores = certificate.scores.map(item =>
      '<span class="aigt-score-chip">N' + item.niveau + ' : ' + Number(item.score) + ' %</span>'
    ).join("");

    return '<div class="aigt-certificate-wrap">' +
      '<article class="aigt-certificate" id="printable-certificate">' +
      '<div class="aigt-cert-border">' +
      '<header class="aigt-cert-heading">' +
      '<div class="aigt-cert-emblem" aria-hidden="true">IGT</div>' +
      '<div class="aigt-cert-institution"><div>RÉPUBLIQUE DÉMOCRATIQUE DU CONGO</div><strong>INSPECTEURBOT RDC</strong><span>ACADÉMIE IGT · FORMATION ET ÉVALUATION PROFESSIONNELLES</span></div>' +
      '<div class="aigt-cert-seal" aria-hidden="true">7<br><small>NIVEAUX</small></div>' +
      '</header>' +
      '<div class="aigt-cert-kicker">ATTESTATION DE RÉUSSITE INTÉGRALE</div>' +
      '<h1>PARCOURS PÉDAGOGIQUE IGT</h1><div class="aigt-cert-rule"><span>✦</span></div>' +
      '<p class="aigt-cert-intro">L’Académie IGT d’InspecteurBot RDC atteste que</p>' +
      '<div class="aigt-cert-name">' + esc(certificate.nomComplet) + '</div>' +
      '<div class="aigt-cert-matricule">' + (certificate.matricule ? "Matricule professionnel : " + esc(certificate.matricule) : "Agent inscrit au parcours pédagogique IGT") + '</div>' +
      '<p class="aigt-cert-body">a suivi et validé l’intégralité du parcours pédagogique de l’Académie IGT, comprenant <strong>sept (7) niveaux de formation et d’évaluation</strong>, et a satisfait, pour chacun des niveaux, à l’examen de passage avec un résultat égal ou supérieur au seuil requis de <strong>80 %</strong>.</p>' +
      '<div class="aigt-cert-achievement">' +
      '<div><span>PARCOURS VALIDÉ</span><strong>07 / 07 niveaux</strong></div>' +
      '<div><span>MOYENNE AUX EXAMENS</span><strong>' + Number(certificate.moyenneExamens) + ' %</strong></div>' +
      '<div><span>GRADE PÉDAGOGIQUE FINAL</span><strong>' + esc(certificate.gradeFinal) + '</strong></div>' +
      '</div>' +
      '<section class="aigt-cert-results"><h2>RÉCAPITULATIF DES ÉVALUATIONS</h2><div class="aigt-cert-scores">' + scores + '</div></section>' +
      '<p class="aigt-cert-recognition">En foi de quoi, la présente attestation est délivrée à l’intéressé(e) pour servir et valoir ce que de droit dans le cadre du parcours de formation et d’évaluation suivi au sein de l’Académie IGT.</p>' +
      '<div class="aigt-cert-footer"><div><span>Délivrée le</span><strong>' + issueDate + '</strong><small>Achèvement du parcours : ' + completionDate + '</small></div>' +
      '<div class="aigt-cert-signature"><strong>RESPONSABLE PÉDAGOGIQUE</strong><span>Académie IGT · InspecteurBot RDC</span></div></div>' +
      '<div class="aigt-cert-validation"><span>RÉFÉRENCE DE L’ATTESTATION</span><strong>' + esc(certificate.numero) + '</strong><small>Document numérique généré à partir des résultats enregistrés dans le compte de l’apprenant.</small></div>' +
      '<div class="aigt-cert-disclaimer">Attestation pédagogique de réussite délivrée par l’Académie IGT d’InspecteurBot RDC. Elle ne constitue ni une nomination, ni une promotion, ni une décision administrative de l’Inspection Générale du Travail ou du Ministère compétent.</div>' +
      '<div class="aigt-cert-brand">INSPECTEURBOT RDC · ACADÉMIE IGT <span>Développé par Inspecteur Limengo (Pmiller) © 2026</span></div>' +
      '</div></article></div>';
  }
}

window.certificationEngine = new CertificationEngine();
