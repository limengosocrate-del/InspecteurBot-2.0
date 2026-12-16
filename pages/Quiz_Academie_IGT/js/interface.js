/* ==========================================================================
   INSPECTEURBOT RDC - ACADÉMIE IGT
   Module Interface: UI Coordinator, Views Router, Profile Editor & Modals
   ========================================================================== */

class InterfaceManager {
  constructor() {
    this.questionBank = [];
    this.activeView = 'view-dashboard';
    this.lastQuestionId = null;
    this.activeMissionId = null;
  }

  async init() {
    // Attendre l'identification Supabase avant de charger les données personnelles du quiz.
    if (!window.persistenceEngine.storageReady) {
      await new Promise(resolve => {
        if (window.persistenceEngine.storageReady) return resolve();
        window.addEventListener('igt-profile-loaded', resolve, { once: true });
      });
    }
    this.runSplashScreen();

    try {
      const resp = await fetch('data/question_bank.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} lors du chargement de la banque de questions`);
      const bank = await resp.json();
      if (!Array.isArray(bank)) throw new Error("Le fichier question_bank.json ne contient pas une liste valide.");
      // Les questions historiques n'ont pas toujours de champ « source ».
      // Sans champ source, elles appartiennent à la banque de formation.
      this.questionBank = bank.filter(q => q && q.id != null && Number(q.niveau) >= 1 && Number(q.niveau) <= 7 && q.question && Array.isArray(q.choix) && Array.isArray(q.bonne) && (!q.source || q.source === 'FORMATION' || q.source === 'EXAMEN'));
      await this.loadAcademyHistory();
      const required = window.niveauEngine.levels;
      this.bankIntegrity = required.map(level => {
        const training = this.questionBank.filter(q => Number(q.niveau) === level.niveau && (!q.source || q.source === 'FORMATION')).length;
        const exams = this.questionBank.filter(q => Number(q.niveau) === level.niveau && q.source === 'EXAMEN').length;
        return { niveau: level.niveau, formation: training, formationAttendue: level.formationReq, examen: exams, examenAttendu: level.examReq, valide: training >= level.formationReq && exams >= level.examReq };
      });
      console.table(this.bankIntegrity);
      if (this.bankIntegrity.some(level => !level.valide)) console.error('Banque Académie incomplète : certains niveaux n’atteignent pas le quota demandé.');
      console.log(`Banque Académie chargée : ${this.questionBank.length} questions.`);
    } catch (err) {
      console.error("Failed to fetch data/question_bank.json:", err);
    }

    this.setupEventListeners();
    this.applyTheme(window.persistenceEngine.getProfile().settings.theme || 'light');
    this.updateDashboardUI();
    this.loadChallengeLeaderboard();
    const refreshLeaderboard = document.getElementById('igt-leaderboard-refresh');
    if (refreshLeaderboard) refreshLeaderboard.addEventListener('click', () => this.loadChallengeLeaderboard());
    const requestedView = new URLSearchParams(window.location.search).get('view');
    if (requestedView === 'missions') this.switchView('view-missions');
  }

  runSplashScreen() {
    const splash = document.getElementById('splash-screen');
    if (!splash) return;

    setTimeout(() => {
      splash.classList.add('fade-out');
      setTimeout(() => {
        splash.style.display = 'none';
        this.animateDashboardOpening();
      }, 500);
    }, 1100);
  }

  setupEventListeners() {
    document.querySelectorAll('[data-target-view]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const targetView = link.getAttribute('data-target-view');
        this.switchView(targetView);
      });
    });

    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    if (btnToggleSidebar) {
      btnToggleSidebar.addEventListener('click', () => {
        document.body.classList.toggle('collapsed-sidebar');
      });
    }

    const btnThemeToggle = document.getElementById('btn-theme-toggle');
    if (btnThemeToggle) btnThemeToggle.addEventListener('click', () => {
      const nextTheme = document.body.classList.contains('light-theme') ? 'dark' : 'light';
      const profile = window.persistenceEngine.getProfile();
      profile.settings.theme = nextTheme;
      window.persistenceEngine.saveProfile(profile);
      this.applyTheme(nextTheme);
    });
  }

  switchView(viewId) {
    this.activeView = viewId;

    document.querySelectorAll('.view-panel').forEach(panel => {
      panel.style.display = 'none';
    });

    const targetPanel = document.getElementById(viewId);
    if (targetPanel) {
      targetPanel.style.display = 'block';
      targetPanel.style.animation = 'fadeIn 250ms ease-out';
    }

    document.querySelectorAll('[data-target-view]').forEach(link => {
      if (link.getAttribute('data-target-view') === viewId) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });

    if (viewId === 'view-formation') {
      this.loadNextFormationQuestion();
    } else if (viewId === 'view-missions') {
      this.renderMissionsList();
    } else if (viewId === 'view-badges') {
      this.renderBadgesOnly();
    } else if (viewId === 'view-certificats') {
      this.renderCertificatesOnly();
    } else if (viewId === 'view-statistiques') {
      this.renderStatistiquesDetail();
    } else if (viewId === 'view-settings') {
      this.updateLivesSettingsUI();
    } else if (viewId === 'view-settings') {
      this.updateLivesSettingsUI();
    } else if (viewId === 'view-dashboard') {
      this.updateDashboardUI();
      this.loadChallengeLeaderboard();
      this.animateDashboardOpening();
    }
  }

  animateDashboardOpening() {
    const profile = window.persistenceEngine.getProfile();
    const currentLvlInfo = window.niveauEngine.getLevelInfo(profile.niveauActuel);
    const questionsMap = profile.questions || {};
    const records = Object.values(questionsMap);

    const levelQuestions = records.filter(q => q.niveau === profile.niveauActuel);
    const levelMastered = levelQuestions.filter(q => q.maitrise >= 70).length;
    const targetPct = currentLvlInfo.formationReq > 0 ? Math.min(100, Math.round((levelMastered / currentLvlInfo.formationReq) * 100)) : 0;

    const fillBar = document.getElementById('dash-main-bar-fill');
    if (fillBar) {
      fillBar.style.width = '0%';
      setTimeout(() => {
        fillBar.style.width = `${targetPct}%`;
      }, 100);
    }

    const pctText = document.getElementById('dash-main-bar-pct');
    if (pctText) {
      let count = 0;
      const step = Math.max(1, Math.floor(targetPct / 20));
      const interval = setInterval(() => {
        count += step;
        if (count >= targetPct) {
          count = targetPct;
          clearInterval(interval);
        }
        pctText.textContent = `${count} %`;
      }, 25);
    }
  }

  async syncAcademyProgress(profile = window.persistenceEngine.getProfile()) {
    const client = window.inspecteurBotAuthClient;
    const user = window.inspecteurBotAuthUser;
    if (!client || !user?.id || !profile) return false;
    const authProfile = window.inspecteurBotAuthProfile || {};
    const authUser = window.inspecteurBotAuthUser || {};
    const localName = profile.userInfo?.nomComplet && profile.userInfo.nomComplet !== 'Inspecteur / Agent IGT'
      ? profile.userInfo.nomComplet
      : '';
    const displayName = authProfile.display_name || authProfile.nom_complet || authProfile.full_name ||
      authUser.user_metadata?.full_name || localName || 'Agent IGT';
    const row = {
      user_id: user.id,
      display_name: String(displayName).slice(0, 160),
      current_level: Math.min(7, Math.max(1, Number(profile.niveauActuel || 1))),
      points: Math.max(0, Number(profile.academyPoints || 0)),
      correct_answers: Math.max(0, Number(profile.academyCorrectAnswers || 0)),
      answered_questions: Math.max(0, Number(profile.academyAnsweredQuestions || 0)),
      updated_at: new Date().toISOString()
    };
    const { error } = await client.from('ib_academy_progress').upsert(row, { onConflict: 'user_id' });
    if (error) throw error;
    return true;
  }

  async loadAcademyHistory() {
    const client = window.inspecteurBotAuthClient;
    const user = window.inspecteurBotAuthUser;
    if (!client || !user?.id) return false;
    try {
      const { data, error } = await client.from('ib_academy_activity_history')
        .select('id,activity_type,level,question_id,question_text,selected_answer_ids,correct_answer_ids,is_correct,exam_session_id,created_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(2000);
      if (error) throw error;
      const profile = window.persistenceEngine.getProfile();
      const byId = new Map((profile.historique || []).map(item => [String(item.id), item]));
      (data || []).forEach(row => byId.set(String(row.id), {
        id: row.id, type: row.activity_type, niveau: Number(row.level), questionId: row.question_id,
        question: row.question_text, choix: row.selected_answer_ids || [], bonnes: row.correct_answer_ids || [],
        correcte: Boolean(row.is_correct), date: row.created_at, examSessionId: row.exam_session_id || null
      }));
      profile.historique = Array.from(byId.values()).sort((x,y) => new Date(y.date) - new Date(x.date)).slice(0,2000);
      window.persistenceEngine.saveProfile(profile);
      return true;
    } catch (error) { console.warn('Historique cloud indisponible; historique local conservé.', error); return false; }
  }

  async syncAcademyHistory(entry) {
    const client = window.inspecteurBotAuthClient;
    const user = window.inspecteurBotAuthUser;
    if (!client || !user?.id || !entry) return false;
    const row = {
      id: entry.id, user_id: user.id, activity_type: entry.type, level: entry.niveau,
      question_id: entry.questionId, question_text: entry.question,
      selected_answer_ids: entry.choix || [], correct_answer_ids: entry.bonnes || [],
      is_correct: Boolean(entry.correcte), exam_session_id: entry.examSessionId || null,
      created_at: entry.date || new Date().toISOString()
    };
    const { error } = await client.from('ib_academy_activity_history').insert(row);
    if (error) throw error;
    return true;
  }

  async loadChallengeLeaderboard() {
    const list = document.getElementById('igt-leaderboard-list');
    const updated = document.getElementById('igt-leaderboard-updated');
    const refresh = document.getElementById('igt-leaderboard-refresh');
    if (!list) return;
    const client = window.inspecteurBotAuthClient;
    if (!client || typeof client.from !== 'function') {
      list.innerHTML = '<p class="igt-leaderboard-empty">Connexion sécurisée indisponible. Réessayez après actualisation.</p>';
      if (updated) updated.textContent = 'Données indisponibles';
      return;
    }
    if (this.leaderboardLoading) return;
    this.leaderboardLoading = true;
    if (refresh) { refresh.disabled = true; refresh.textContent = 'Actualisation…'; }
    list.innerHTML = '<div class="igt-leaderboard-loading"><span class="igt-rank-spinner"></span> Chargement du classement Académie…</div>';
    try {
      const result = await client.from('ib_academy_leaderboard')
        .select('user_id,display_name,current_level,points,correct_answers,answered_questions,updated_at')
        .gt('points', 0)
        .order('points', { ascending: false })
        .order('current_level', { ascending: false })
        .order('correct_answers', { ascending: false })
        .limit(20);
      if (result.error) throw result.error;
      const rows = Array.isArray(result.data) ? result.data : [];
      if (!rows.length) {
        list.innerHTML = '<p class="igt-leaderboard-empty">Le classement apparaîtra dès que les agents auront répondu aux questions du Quiz Académie.</p>';
      } else {
        const currentUser = window.inspecteurBotAuthUser;
        list.replaceChildren();
        rows.forEach((agent, index) => {
          const row = document.createElement('div');
          row.className = 'igt-leaderboard-row' + (index < 3 ? ' is-top-three rank-' + (index + 1) : '');
          const rank = document.createElement('span');
          rank.className = 'igt-leaderboard-rank';
          rank.textContent = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : String(index + 1).padStart(2, '0');
          const identity = document.createElement('span');
          identity.className = 'igt-leaderboard-identity';
          const name = document.createElement('strong');
          name.textContent = agent.display_name || 'Agent IGT';
          if (currentUser?.id && agent.user_id === currentUser.id) name.textContent += ' · Vous';
          const detail = document.createElement('small');
          detail.textContent = 'Niveau ' + Number(agent.current_level || 1) + ' · ' + Number(agent.correct_answers || 0) + ' bonnes réponses';
          identity.append(name, detail);
          const points = document.createElement('span');
          points.className = 'igt-leaderboard-points';
          points.textContent = Number(agent.points || 0).toLocaleString('fr-FR') + ' pts';
          row.append(rank, identity, points);
          list.append(row);
        });
      }
      if (updated) updated.textContent = 'Points du Quiz Académie · actualisé à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch (error) {
      console.error('Classement Académie indisponible:', error);
      list.innerHTML = '<p class="igt-leaderboard-empty">Impossible de charger le classement Académie. Vérifiez la connexion puis actualisez.</p>';
      if (updated) updated.textContent = 'Actualisation nécessaire';
    } finally {
      this.leaderboardLoading = false;
      if (refresh) { refresh.disabled = false; refresh.textContent = '↻ Actualiser'; }
    }
  }

  updateDashboardUI() {
    const profile = window.persistenceEngine.getProfile();
    const currentLvlInfo = window.niveauEngine.getLevelInfo(profile.niveauActuel);
    const userInfo = profile.userInfo || {};

    // 26.5 Dynamic Greeting with custom user name if defined!
    const greetingEl = document.getElementById('user-greeting-heading');
    if (greetingEl) {
      const userDisplayName = userInfo.nomComplet || profile.grade;
      greetingEl.textContent = `Bonjour, ${userDisplayName} 👋`;
    }

    const levelBadgePill = document.getElementById('user-grade-pill');
    if (levelBadgePill) {
      levelBadgePill.textContent = `Niveau 0${profile.niveauActuel} — ${profile.grade}`;
    }

    // Populate profile modal input fields
    const inputName = document.getElementById('prof-input-name');
    const inputMat = document.getElementById('prof-input-mat');
    const inputDir = document.getElementById('prof-input-dir');
    const inputAnt = document.getElementById('prof-input-ant');

    if (inputName) inputName.value = userInfo.nomComplet || "";
    if (inputMat) inputMat.value = userInfo.matricule || "";
    if (inputDir) inputDir.value = userInfo.direction || "";
    if (inputAnt) inputAnt.value = userInfo.antenne || "";

    // 26.6 Main Progress Card
    const questionsMap = profile.questions || {};
    const records = Object.values(questionsMap);
    const masteredCount = records.filter(q => q.maitrise >= 70).length;
    const stats = profile.statistiques || { vues: 0, bonnes: 0, mauvaises: 0, tempsTotal: 0 };
    const successRate = stats.vues > 0 ? Math.round((stats.bonnes / stats.vues) * 100) : 0;

    const elMasteredText = document.getElementById('dash-main-mastered-count');
    if (elMasteredText) elMasteredText.textContent = `${masteredCount} compétences maîtrisées`;

    const elSuccessRateText = document.getElementById('dash-main-success-rate');
    if (elSuccessRateText) elSuccessRateText.textContent = `${successRate} % de réussite`;

    // 26.8 Activity Summary Grid
    const elActMaitrise = document.getElementById('act-val-maitrise');
    const elActReussite = document.getElementById('act-val-reussite');
    const elActTemps = document.getElementById('act-val-temps');
    const elActSerie = document.getElementById('act-val-serie');

    if (elActMaitrise) elActMaitrise.textContent = masteredCount.toString();
    if (elActReussite) elActReussite.textContent = `${successRate} %`;
    if (elActTemps) elActTemps.textContent = `${Math.round((stats.tempsTotal || 0) / 3600)} h`;
    const activityDays = [...new Set((profile.historique || []).map(item => String(item.date || '').slice(0,10)).filter(Boolean))].sort().reverse();
    let activeStreak = 0;
    const today = new Date();
    for (let offset = 0; offset < activityDays.length; offset++) {
      const expected = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset)).toISOString().slice(0,10);
      if (activityDays.includes(expected)) activeStreak++;
      else if (offset === 0) continue;
      else break;
    }
    if (elActSerie) elActSerie.textContent = `${activeStreak} jour(s)`;

    // 26.9 Points faibles calculés uniquement à partir de la progression locale du compte connecté.
    const weakPointsBox = document.getElementById('weak-points-breakdown-list');
    if (weakPointsBox) {
      const categoriesList = [
        { name: "Procès-verbaux & Mises en demeure", color: "🔴", match: /proc[eè]s.?verb|mise.?en.?demeure|\bpv\b/i },
        { name: "Temps de travail & Heures sup", color: "🟠", match: /temps.?de.?travail|heures?.?sup|dur[eé]e.?du.?travail|horaire/i },
        { name: "Main d'œuvre étrangère (Arrêté 86/001)", color: "🟡", match: /main.?d.?œuvre.?[eé]trang[eè]re|travailleur.?[eé]tranger|86.?001/i }
      ];
      const recordsById = profile.questions || {};
      const bank = Array.isArray(this.questionBank) ? this.questionBank : [];
      weakPointsBox.innerHTML = categoriesList.map(item => {
        const categoryQuestions = bank.filter(question =>
          item.match.test([question.categorie, question.category, question.question, question.source_document].filter(Boolean).join(' '))
        );
        let records = categoryQuestions.map(question => recordsById[question.id]).filter(Boolean);
        if (!records.length) {
          records = Object.values(recordsById).filter(record =>
            item.match.test([record.categorie, record.category, record.questionText].filter(Boolean).join(' '))
          );
        }
        const mastery = records.length
          ? Math.round(records.reduce((sum, record) => sum + Math.max(0, Math.min(100, Number(record.maitrise) || 0)), 0) / records.length)
          : null;
        const difficulty = mastery === null ? null : 100 - mastery;
        const display = difficulty === null ? 'Pas encore évalué' : difficulty + ' %';
        const width = difficulty === null ? 0 : difficulty;
        return `
          <div style="margin-bottom:0.85rem;">
            <div style="display:flex;justify-content:space-between;gap:10px;font-size:0.85rem;font-weight:700;margin-bottom:0.25rem;">
              <span>${item.color} ${item.name}</span>
              <span>${display}</span>
            </div>
            <div class="progress-container" style="height:6px;margin:0;">
              <div class="progress-fill" style="width:${width}%;background:${difficulty !== null && difficulty >= 50 ? 'var(--accent-red)' : 'var(--accent-gold)'};"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // 26.10 Level Roadmap Timeline
    const pathwayContainer = document.getElementById('level-pathway-timeline');
    if (pathwayContainer) {
      pathwayContainer.innerHTML = window.niveauEngine.levels.map(lvl => {
        const isPassed = lvl.niveau < profile.niveauActuel;
        const isCurrent = lvl.niveau === profile.niveauActuel;

        return `
          <div style="display:flex; align-items:center; gap:0.85rem; padding:0.4rem 0;">
            <span style="font-weight:900; font-size:1.1rem; width:24px; text-align:center; color:${isPassed ? 'var(--accent-green)' : (isCurrent ? 'var(--accent-gold)' : 'var(--text-dim)')};">
              ${isPassed ? '✓' : (isCurrent ? '●' : '🔒')}
            </span>
            <span style="font-weight:${isCurrent ? '800' : '600'}; color:${isCurrent ? 'var(--text-main)' : 'var(--text-muted)'}; font-size:0.92rem;">
              Niveau ${lvl.niveau} — ${lvl.grade}
            </span>
          </div>
        `;
      }).join('');
    }

    // 26.11 Level Cards Grid
    const levelCardsContainer = document.getElementById('level-cards-container');
    if (levelCardsContainer) {
      levelCardsContainer.innerHTML = window.niveauEngine.levels.map(lvl => {
        const isUnlocked = lvl.niveau <= profile.niveauActuel;
        const isCurrent = lvl.niveau === profile.niveauActuel;

        return `
          <div class="glass-card" style="${isCurrent ? 'border-color:var(--accent-gold); background:rgba(251,191,36,0.08);' : ''}">
            <div class="card-title">
              <span>NIVEAU 0${lvl.niveau}</span>
              <span>${isUnlocked ? (isCurrent ? '⭐ ACTIF' : '✓ ACCOMPLI') : '🔒 VERROUILLÉ'}</span>
            </div>
            <h4 style="font-size:1rem; font-weight:800; color:var(--text-main); margin-bottom:0.4rem;">${lvl.grade}</h4>
            <p style="font-size:0.82rem; color:var(--text-muted); margin-bottom:0.75rem;">${lvl.title}</p>
            <div style="font-size:0.8rem; color:var(--text-dim); margin-bottom:1rem;">
              📚 ${lvl.formationReq} questions • 🎓 Examen : ${lvl.examReq} q.
            </div>
            ${isUnlocked ? 
              `<button class="btn-gold" style="width:100%; font-size:0.85rem;" onclick="window.interfaceEngine.startLevelPractice(${lvl.niveau})">S'entraîner au Niveau ${lvl.niveau} →</button>` : 
              `<button class="btn-glass" style="width:100%; font-size:0.85rem;" disabled>Requis : Examen Niv. ${lvl.niveau - 1} (≥80%)</button>`
            }
          </div>
        `;
      }).join('');
    }
  }

  saveUserProfileFields() {
    const profile = window.persistenceEngine.getProfile();
    if (!profile.userInfo) profile.userInfo = {};

    const inputName = document.getElementById('prof-input-name');
    const inputMat = document.getElementById('prof-input-mat');
    const inputDir = document.getElementById('prof-input-dir');
    const inputAnt = document.getElementById('prof-input-ant');

    if (inputName) profile.userInfo.nomComplet = inputName.value.trim() || profile.grade;
    if (inputMat) profile.userInfo.matricule = inputMat.value.trim();
    if (inputDir) profile.userInfo.direction = inputDir.value.trim();
    if (inputAnt) profile.userInfo.antenne = inputAnt.value.trim();

    window.persistenceEngine.saveProfile(profile);
    this.updateDashboardUI();
    this.showToast("Profil professionnel enregistré avec succès !", "success");
    this.toggleProfileModal();
  }

  startLevelPractice(levelNum) {
    const profile = window.persistenceEngine.getProfile();
    profile.niveauActuel = levelNum;
    profile.grade = window.niveauEngine.getLevelInfo(levelNum).grade;
    window.persistenceEngine.saveProfile(profile);

    this.switchView('view-formation');
  }

  updateLivesSettingsUI() {
    const profile = window.persistenceEngine.getProfile();
    const current = Math.max(0, Number(profile.vies ?? 5));
    const maximum = Math.max(1, Number(profile.maxVies ?? 5));
    const label = document.getElementById('settings-lives-count');
    const button = document.getElementById('settings-refill-lives');
    if (label) label.textContent = current + ' / ' + maximum + ' vies';
    if (button) {
      button.disabled = current >= maximum;
      button.textContent = current >= maximum ? '❤️ Vos vies sont au maximum' : '🔄 Récupérer ' + maximum + ' vies';
    }
  }

  updateLivesSettingsUI() {
    const profile = window.persistenceEngine.getProfile();
    const current = Math.max(0, Number(profile.vies ?? 5));
    const maximum = Math.max(1, Number(profile.maxVies ?? 5));
    const label = document.getElementById('settings-lives-count');
    const button = document.getElementById('settings-refill-lives');
    if (label) label.textContent = current + ' / ' + maximum + ' vies';
    if (button) { button.disabled = current >= maximum; button.textContent = current >= maximum ? '❤️ Vos vies sont au maximum' : '🔄 Récupérer ' + maximum + ' vies'; }
  }

  loadNextFormationQuestion() {
    const profile = window.persistenceEngine.getProfile();
    const container = document.getElementById('quiz-question-container');
    if (Number(profile.vies) <= 0) {
      if (container) container.innerHTML = `
        <div class="glass-card" style="text-align:center;padding:2.5rem 1.5rem;">
          <div style="font-size:3.2rem;margin-bottom:1rem;">💔</div>
          <h2>Vos 5 vies sont épuisées</h2>
          <p style="color:var(--text-muted);margin:1rem 0;line-height:1.7;">Vous avez échoué cinq fois. Rendez-vous dans <strong>Paramètres</strong> pour récupérer vos vies. Votre progression reste enregistrée et les prochaines questions seront choisies automatiquement sans répétition avant la fin du cycle du niveau.</p>
          <button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">⚙️ Ouvrir les paramètres</button>
        </div>`;
      return;
    }
    if (!Array.isArray(this.questionBank) || !this.questionBank.length) {
      if (container) container.innerHTML = `<div class="glass-card">La banque de questions n'a pas pu être chargée. Vérifiez votre connexion puis actualisez la page.</div>`;
      return;
    }
    const nextQ = window.revisionEngine.selectNextQuestion(this.questionBank, profile, profile.niveauActuel, this.lastQuestionId);
    if (!nextQ) { if (container) container.innerHTML = `<div class="glass-card">Aucune question n'est encore enregistrée pour le niveau ${profile.niveauActuel}. La banque contient ${this.questionBank.filter(q => Number(q.niveau) === Number(profile.niveauActuel)).length} question(s) pour ce niveau.</div>`; return; }
    this.lastQuestionId = nextQ.id;
    window.quizEngine.loadQuestion(nextQ, container, () => this.loadNextFormationQuestion());
  }

  startOfficialExam() {
    const profile = window.persistenceEngine.getProfile();
    if (Number(profile.vies ?? 5) <= 0) {
      const container = document.getElementById('exam-question-container');
      if (container) container.innerHTML = `<div class="glass-card" style="text-align:center;padding:2.5rem 1.5rem;"><div style="font-size:3rem">💔</div><h2>Vos vies sont épuisées</h2><p style="color:var(--text-muted);margin:1rem 0;">La règle des vies s'applique également aux examens. Récupérez vos vies dans les paramètres pour reprendre.</p><button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">⚙️ Récupérer mes vies</button></div>`;
      return;
    }
    const session = window.examinationEngine.startExam(this.questionBank, profile, profile.niveauActuel);

    if (!session) {
      const shortage = window.examinationEngine.lastShortage;
      this.showToast(shortage ? `Banque insuffisante : ${shortage.available}/${shortage.required} questions disponibles au niveau ${shortage.niveau}.` : "Impossible de démarrer l'examen.", "error");
      return;
    }

    this.renderExamStep(session.questions[0]);
  }

  renderExamStep(question) {
    const container = document.getElementById('exam-question-container');
    if (!container) return;

    window.quizEngine.loadQuestion(question, container, () => {
      const choiceIds = window.quizEngine.selectedOptionIds;
      const stepResult = window.examinationEngine.recordExamAnswer(choiceIds);

      if (stepResult.sessionOver) {
        this.renderExamResultsUI(stepResult.result);
      } else {
        this.renderExamStep(stepResult.nextQuestion);
      }
    });
  }

  renderExamResultsUI(res) {
    const container = document.getElementById('exam-question-container');
    if (!container) return;

    container.innerHTML = `
      <div class="glass-card" style="text-align:center; padding:3rem;">
        <div style="font-size:3.5rem; margin-bottom:1rem;">${res.reussi ? '🎉' : '❌'}</div>
        <h2 style="font-size:1.8rem; font-weight:900;">${res.reussi ? "EXAMEN RÉUSSI !" : "EXAMEN ÉCHOUÉ"}</h2>
        <div style="font-size:2.5rem; font-weight:900; color:${res.reussi ? 'var(--accent-green)' : 'var(--accent-red)'}; margin:1rem 0;">
          ${res.score}%
        </div>
        <p style="color:var(--text-muted); max-width:560px; margin:0 auto 1.5rem auto;line-height:1.7;">
          ${res.reussi
            ? (res.niveauDebloque
              ? `Félicitations ! Vous avez validé le niveau ${res.niveau} — ${res.grade} et débloqué le niveau ${res.niveauDebloque} — ${window.niveauEngine.getLevelInfo(res.niveauDebloque).grade}. Votre parcours professionnel IGT progresse.`
              : `Félicitations ! Vous avez validé le niveau ${res.niveau} — ${res.grade}. Vous avez atteint le plus haut niveau du parcours Académie IGT.`)
            : (res.viesEpuisees
              ? `Examen interrompu : vos vies sont épuisées. ${res.bonnes} bonne(s) réponse(s) sur ${res.questions}. Récupérez vos vies dans les paramètres avant une nouvelle tentative.`
              : `Vous avez obtenu ${res.bonnes} bonne(s) réponse(s) sur ${res.questions}. Le seuil de validation est de 80 %. Révisez vos difficultés puis présentez une nouvelle tentative.`)
          }
        </p>
        <div style="display:flex; justify-content:center; gap:1rem;">
          <button class="btn-glass" onclick="window.interfaceEngine.switchView('view-dashboard')">Tableau de Bord</button>
          ${res.reussi ? `<button class="btn-gold" onclick="window.interfaceEngine.switchView('view-certificats')">📜 Voir mon Certificat</button>` : (res.viesEpuisees ? `<button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">⚙️ Récupérer mes vies</button>` : `<button class="btn-gold" onclick="window.interfaceEngine.startOfficialExam()">🔄 Réessayer L'Examen</button>`)}
        </div>
      </div>
    `;
  }

  renderMissionsList(filter = '') {
    const container = document.getElementById('missions-list-container');
    if (!container) return;
    const missions = window.missionEngine.getMissions();
    const query = String(filter || '').trim().toLocaleLowerCase('fr');
    const records = window.persistenceEngine.getProfile().missions || [];
    const completed = records.filter(r => r.terminee).length;
    const visible = missions.filter(m => !query || [m.titre,m.secteur,m.entreprise,m.motif].join(' ').toLocaleLowerCase('fr').includes(query));
    container.innerHTML = `
      <div class="glass-card" style="margin-bottom:1rem">
        <h2>🎯 Simulations de missions d'inspection</h2>
        <p style="color:var(--text-muted)">160 simulations · 640 étapes professionnelles · 16 domaines de contrôle.</p>
        <p><strong>${completed}/160</strong> missions terminées sur ce compte.</p>
        <input id="mission-search" type="search" placeholder="Rechercher : SMIG, PV, corruption, ONEM, rapport…" value="${filter.replace(/&/g,'&amp;').replace(/"/g,'&quot;')}" style="box-sizing:border-box;width:100%;padding:12px;border:1px solid var(--border-glass);border-radius:10px;background:var(--bg-card);color:var(--text-main)">
      </div>
      <div id="mission-results">
      ${visible.length ? visible.map(m=>{
        const record=records.find(r=>r.id===m.id);
        return `<div class="glass-card" style="margin-bottom:1rem">
          <div class="card-title"><span>${m.titre}</span><span class="badge-level-pill">${m.secteur}</span></div>
          <p style="color:var(--text-muted);font-size:.9rem"><strong>Établissement :</strong> ${m.entreprise} · ${m.effectif} travailleurs</p>
          <p style="font-size:.88rem;color:var(--text-dim)">${m.motif}</p>
          <p style="font-size:.82rem;color:var(--text-muted)">4 étapes · ${record?.terminee?'Terminée':'À effectuer'} · ${Number(record?.tentatives||0)} réponses enregistrées</p>
          <button class="btn-gold" onclick="window.interfaceEngine.runMission('${m.id}')">${record?.terminee?'Recommencer la simulation':'Lancer la simulation'} →</button>
        </div>`;
      }).join('') : '<div class="glass-card">Aucune simulation ne correspond à cette recherche.</div>'}
      </div>`;
    const search=document.getElementById('mission-search');
    if(search)search.addEventListener('input',()=>{
      const value=search.value, cursor=search.selectionStart;
      this.renderMissionsList(value);
      const next=document.getElementById('mission-search');
      if(next){next.focus();next.setSelectionRange(cursor,cursor);}
    });
  }

  runMission(missionId) {
    const m=window.missionEngine.getMissionById(missionId);
    if(!m)return;
    this.activeMissionId=missionId;
    this.activeMissionStep=0;
    this.renderMissionStep();
  }

  renderMissionStep(feedback = '') {
    const m=window.missionEngine.getMissionById(this.activeMissionId);
    const container=document.getElementById('missions-list-container');
    if(!m||!container)return;
    const index=this.activeMissionStep,step=m.etapes[index];
    container.innerHTML=`
      <div class="glass-card">
        <button class="btn-glass" onclick="window.interfaceEngine.renderMissionsList()">← Retour aux missions</button>
        <h3 style="color:var(--accent-gold);margin:1rem 0 .5rem">${m.titre}</h3>
        <p style="color:var(--text-muted)">Étape ${index+1}/${m.etapes.length} · ${m.secteur}</p>
        ${feedback ? `<div role="status" style="padding:12px;border-radius:10px;margin:12px 0;background:var(--bg-active)">${feedback}</div>` : ''}
        <p style="font-weight:800;font-size:1.05rem;margin:1rem 0">${step.question}</p>
        <div class="options-grid">${step.choix.map(c=>`<button type="button" class="option-card" onclick="window.interfaceEngine.submitMissionChoice('${m.id}',${index},'${c.id}')"><span class="option-key">${c.id}</span><span>${c.texte}</span></button>`).join('')}</div>
      </div>`;
  }

  submitMissionChoice(missionId,stepIdx,choiceId) {
    const m=window.missionEngine.getMissionById(missionId);
    if(!m||stepIdx!==this.activeMissionStep)return;
    const correct=window.missionEngine.evaluateStep(missionId,stepIdx,choiceId);
    const profile=window.persistenceEngine.getProfile();
    window.missionEngine.recordAnswer(profile,missionId,correct);
    window.persistenceEngine.saveProfile(profile);
    if(!correct){
      const step=m.etapes[stepIdx];
      this.renderMissionStep('Réponse non conforme. Bonne démarche : '+step.choix.find(c=>step.bonne.includes(c.id)).texte+'. '+step.expl+' Vous pouvez réessayer cette étape.');
      this.showToast('Réponse à revoir : relisez les explications.','error');
      return;
    }
    if(stepIdx+1<m.etapes.length){
      this.activeMissionStep++;
      this.renderMissionStep('Étape validée. '+m.etapes[stepIdx].expl);
      return;
    }
    window.missionEngine.completeMission(profile,missionId,m.etapes.length);
    window.persistenceEngine.saveProfile(profile);
    this.updateDashboardUI();
    const container=document.getElementById('missions-list-container');
    if(container)container.innerHTML=`<div class="glass-card" style="text-align:center"><h2>✅ Simulation terminée</h2><p>Vous avez traité les 4 étapes de « ${m.titre} ».</p><p>Vos réponses et la date de fin sont enregistrées dans vos statistiques.</p><button class="btn-gold" onclick="window.interfaceEngine.renderMissionsList()">Retour aux 160 missions</button></div>`;
  }

  renderBadgesOnly() {
    const profile = window.persistenceEngine.getProfile();
    window.certificationEngine.checkEarnedBadges(profile);
    const container = document.getElementById('badges-container');
    if (!container) return;

    container.innerHTML = `
      <h2 style="margin-bottom:1rem;">🏅 Badges Professionnels IGT</h2>
      <div class="dashboard-grid">
        ${window.certificationEngine.badges.map(b => {
          const isEarned = profile.niveauActuel >= b.minLevel;
          return `
            <div class="glass-card" style="text-align:center; opacity:${isEarned ? '1' : '0.45'};">
              <div style="font-size:3rem; margin-bottom:0.5rem;">${b.icon}</div>
              <h3 style="font-size:1rem; font-weight:800;">${b.title}</h3>
              <p style="font-size:0.8rem; color:var(--text-muted); margin:0.4rem 0;">${b.desc}</p>
              <span class="badge-level-pill">${isEarned ? 'Obtenu' : 'Verrouillé'}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderCertificatesOnly() {
    const profile = window.persistenceEngine.getProfile();
    const container = document.getElementById('certificates-container');
    if (!container) return;

    const candidateName = profile.userInfo && profile.userInfo.nomComplet ? profile.userInfo.nomComplet : "Inspecteur / Agent IGT";

    container.innerHTML = `
      <h2 style="margin-bottom:1rem;">📜 Certificat Officiel IGT</h2>
      ${window.certificationEngine.generateCertificateHTML(
        candidateName,
        profile.niveauActuel,
        profile.grade,
        profile.statistiques.maitriseGlobale || 0
      )}
    `;
  }

  renderStatistiquesDetail() {
    const profile = window.persistenceEngine.getProfile();
    const container = document.getElementById('stats-detail-grid');
    if (!container) return;
    const questions = Object.values(profile.questions || {});
    const exams = Array.isArray(profile.examens) ? profile.examens : [];
    const missions = Array.isArray(profile.missions) ? profile.missions : [];
    const history = Array.isArray(profile.historique) ? profile.historique : [];
    const trainingAnswered = questions.reduce((sum, q) => sum + Number(q.vues || 0), 0);
    const trainingCorrect = questions.reduce((sum, q) => sum + Number(q.bonnes || 0), 0);
    const trainingErrors = questions.reduce((sum, q) => sum + Number(q.mauvaises || 0), 0);
    const examAnswers = history.filter(item => item.questionId && item.type === 'EXAMEN');
    const examCorrect = examAnswers.filter(item => item.correcte).length;
    const examErrors = examAnswers.filter(item => !item.correcte).length;
    const answered = trainingAnswered + examAnswers.length;
    const correct = trainingCorrect + examCorrect;
    const errors = trainingErrors + examErrors;
    const accuracy = answered ? Math.round(correct / answered * 100) : 0;
    const mastery = Number(profile.statistiques?.maitriseGlobale || 0);
    const seconds = Number(profile.statistiques?.tempsTotal || 0);
    const completedMissions = missions.filter(m => m.terminee).length;
    const examPassed = exams.filter(e => e.reussi).length;
    const examFailed = exams.filter(e => !e.reussi).length;
    const missionSteps = missions.reduce((sum, m) => sum + Number(m.tentatives || 0), 0);
    const bank = Array.isArray(this.questionBank) ? this.questionBank : [];
    const byLevel = window.niveauEngine.levels.map(level => {
      const pool = bank.filter(q => Number(q.niveau) === level.niveau && (!q.source || q.source === 'FORMATION'));
      const seen = pool.filter(q => Number(profile.questions?.[q.id]?.vues || 0) > 0).length;
      return { ...level, seen, pct: pool.length ? Math.round(seen / pool.length * 100) : 0 };
    });
    container.innerHTML = `
      <style>
        #stats-detail-grid .stats-metric h3,#stats-detail-grid .stats-metric .card-value{color:var(--text-main)!important}
        #stats-detail-grid .stats-metric{color:var(--text-main)}
        #stats-detail-grid .stats-clickable{width:100%;text-align:left;border:0;background:transparent;color:var(--text-main);font:inherit;cursor:pointer;padding:0}
        #stats-detail-grid .stats-clickable:focus-visible{outline:3px solid var(--accent-gold);outline-offset:4px;border-radius:8px}
      </style>
      <div class="glass-card stats-metric"><h3>Questions traitées</h3><div class="card-value">${answered}</div></div>
      <div class="glass-card stats-metric"><h3>Bonnes réponses</h3><div class="card-value">${correct}</div></div>
      <div class="glass-card stats-metric"><button class="stats-clickable" type="button" onclick="window.interfaceEngine.renderStatistiquesErrors()"><h3>Erreurs <span aria-hidden="true">↗</span></h3><div class="card-value">${errors}</div><small>Cliquer pour consulter uniquement les erreurs</small></button></div>
      <div class="glass-card stats-metric"><h3>Taux de réussite</h3><div class="card-value">${accuracy}%</div></div>
      <div class="glass-card stats-metric"><h3>Maîtrise globale</h3><div class="card-value">${mastery}%</div></div>
      <div class="glass-card stats-metric"><h3>Temps de formation enregistré</h3><div class="card-value">${Math.floor(seconds/3600)} h ${Math.floor((seconds%3600)/60)} min</div></div>
      <div class="glass-card stats-metric"><h3>Examens réussis</h3><div class="card-value">${examPassed}</div></div>
      <div class="glass-card stats-metric"><h3>Examens échoués</h3><div class="card-value">${examFailed}</div></div>
      <div class="glass-card stats-metric"><h3>Missions terminées</h3><div class="card-value">${completedMissions} / 160</div></div>
      <div class="glass-card stats-metric"><h3>Étapes de mission répondues</h3><div class="card-value">${missionSteps}</div></div>
      <div id="stats-errors-panel" class="glass-card" style="grid-column:1/-1;display:none"></div>
      <div class="glass-card" style="grid-column:1/-1;color:var(--text-main)">
        <h3 style="color:var(--text-main)">Progression par niveau — questions de formation réellement consultées</h3>
        ${byLevel.map(level=>`<div style="margin:.85rem 0"><div style="display:flex;justify-content:space-between;gap:8px;font-weight:700;font-size:.88rem"><span>Niveau ${level.niveau} — ${level.grade}</span><span>${level.seen}/${level.formationReq} (${level.pct}%)</span></div><div class="progress-container" style="height:8px;margin-top:6px"><div class="progress-fill" style="width:${level.pct}%"></div></div></div>`).join('')}
      </div>
      <div class="glass-card" style="grid-column:1/-1;color:var(--text-main)">
        <h3 style="color:var(--text-main)">Derniers examens</h3>
        ${exams.length ? exams.slice(0,10).map(e=>`<p style="display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--border-glass);padding:8px 0"><span>Niveau ${e.niveau} · ${e.date || 'Date inconnue'}</span><strong>${e.score}% — ${e.reussi?'Réussi':'Échoué'}</strong></p>`).join('') : '<p style="color:var(--text-muted)">Aucun examen enregistré pour le moment.</p>'}
      </div>
    `;
  }

  renderStatistiquesErrors() {
    const panel = document.getElementById('stats-errors-panel');
    if (!panel) return;
    const profile = window.persistenceEngine.getProfile();
    const history = (profile.historique || []).filter(item =>
      item.questionId && (item.type === 'FORMATION' || item.type === 'EXAMEN') && item.correcte === false
    );
    const bank = this.questionBank || [];
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    panel.style.display = 'block';
    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap">
        <h3 style="color:var(--text-main)">❌ Historique des erreurs (${history.length})</h3>
        <button type="button" class="btn-glass" onclick="document.getElementById('stats-errors-panel').style.display='none'">Fermer</button>
      </div>
      ${history.length ? history.slice(0,100).map((item,index)=>{
        const q = bank.find(question => String(question.id) === String(item.questionId));
        const selected = q ? q.choix.filter(choice => (item.choix || []).includes(choice.id)).map(choice=>choice.texte) : [];
        const correct = q ? q.choix.filter(choice => (item.bonnes || []).includes(choice.id)).map(choice=>choice.texte) : [];
        return `<article style="padding:1rem 0;border-bottom:1px solid var(--border-glass)">
          <p style="font-weight:800;color:var(--text-main)">${index+1}. ${escapeHtml(item.question || q?.question || 'Question indisponible')}</p>
          <p style="color:var(--accent-red);margin:.5rem 0">Votre réponse : ${escapeHtml(selected.join(' / ') || 'Aucune réponse (temps écoulé)')}</p>
          <p style="color:var(--accent-green);margin:.5rem 0">Bonne réponse : ${escapeHtml(correct.join(' / ') || 'Réponse non disponible')}</p>
          <small style="color:var(--text-muted)">${escapeHtml(item.type)} · Niveau ${Number(item.niveau || 1)} · ${new Date(item.date).toLocaleString('fr-FR')}</small>
        </article>`;
      }).join('') : '<p style="color:var(--text-muted)">Aucune erreur enregistrée dans cet historique.</p>'}
    `;
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }

    toggleNotificationModal() {
    const modal = document.getElementById('notification-modal');
    if (modal) {
      modal.classList.toggle('show');
    }
  }

  toggleProfileModal() {
    const modal = document.getElementById('profile-modal');
    if (modal) {
      modal.classList.toggle('show');
    }
  }

  applyTheme(themeName) {
    const theme = themeName === 'dark' ? 'dark' : 'light';
    if (window.InspecteurBotTheme) window.InspecteurBotTheme.setTheme(theme);
    const profile = window.persistenceEngine?.getProfile?.();
    if (profile) {
      profile.settings = profile.settings || {};
      profile.settings.theme = theme;
      window.persistenceEngine.saveProfile(profile);
    }
    document.body.classList.remove('light-theme', 'dark-theme', 'dark');
    document.body.classList.add(theme === 'dark' ? 'dark-theme' : 'light-theme');
    const button=document.getElementById('btn-theme-toggle');
    if(button){button.textContent=theme==='dark'?'☀️':'🌙';button.setAttribute('aria-label',theme==='dark'?'Activer le thème clair':'Activer le thème sombre');button.title=button.getAttribute('aria-label');}
    const select=document.getElementById('select-theme');
    if(select)select.value=theme;
  }

  showToast(msg, type = "info") {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div>${type === 'success' ? '✅' : (type === 'error' ? '❌' : 'ℹ️')}</div>
      <div>${msg}</div>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3500);
  }
}

window.interfaceEngine = new InterfaceManager();

document.addEventListener('DOMContentLoaded', () => {
  window.interfaceEngine.init();
});
