/* ==========================================================================
   INSPECTEURBOT RDC - ACADÉMIE IGT
   Module Reward System: Virtual Rewards, XP, Currency & Disclaimer
   ========================================================================== */

class RewardSystem {
  constructor() {
    this.disclaimerNote = "Ces récompenses sont virtuelles et destinées exclusivement à la progression pédagogique.";
  }

  awardAnswer(profile, question, isCorrect, lifeType = 'formation') {
    const livesKey = lifeType === 'examen' ? 'examenVies' : 'vies';
    const maxKey = lifeType === 'examen' ? 'maxExamenVies' : 'maxVies';
    if (!isCorrect) {
      profile[livesKey] = Math.max(0, Number(profile[livesKey] ?? profile[maxKey] ?? 5) - 1);
      this.logAction(profile, "ÉCHEC", `Réponse incorrecte à ${question.id}. Vies ${lifeType}: ${profile[livesKey]}`);
      return { xpGained: 0, rewardAmount: 0, livesLeft: profile[livesKey] };
    }

    // Award XP and Virtual Money
    const xpGained = question.niveau * 25 + (question.piege ? 50 : 0);
    const rewardObj = question.recompense || { type: "CDF", montant: 5000 };
    
    profile.xp += xpGained;
    if (rewardObj.type === "CDF") {
      profile.solde.CDF += rewardObj.montant;
    } else if (rewardObj.type === "USD") {
      profile.solde.USD += rewardObj.montant;
    }

    this.logAction(profile, "RÉUSSITE", `+${xpGained} XP, +${rewardObj.montant} ${rewardObj.type} virtuels (${question.id})`);
    return { xpGained, rewardAmount: rewardObj.montant, currency: rewardObj.type, livesLeft: profile.vies };
  }

  refillLives(profile, lifeType = 'formation') {
    const isExam = lifeType === 'examen';
    const livesKey = isExam ? 'examenVies' : 'vies';
    const maxKey = isExam ? 'maxExamenVies' : 'maxVies';
    const wasExhausted = Number(profile[livesKey] || 0) <= 0;
    profile[livesKey] = profile[maxKey] || 5;
    // Le renouvellement des vies ne remet jamais à zéro les points cumulés.
    profile.academyCorrectAnswers = Math.max(
      Number(profile.academyCorrectAnswers || 0),
      Number(profile.academyPoints || 0)
    );
    profile.academyPoints = profile.academyCorrectAnswers;
    window.persistenceEngine.saveProfile(profile);
    if (window.interfaceEngine?.syncAcademyProgress) {
      window.interfaceEngine.syncAcademyProgress(profile).catch(err => console.warn('Score Académie non synchronisé après recharge des vies:', err));
    }
  }

  logAction(profile, actionType, details) {
    if (!profile.historique) profile.historique = [];
    profile.historique.unshift({
      date: new Date().toISOString(),
      action: actionType,
      details: details
    });
    if (profile.historique.length > 50) profile.historique.pop();
  }
}

window.rewardEngine = new RewardSystem();
