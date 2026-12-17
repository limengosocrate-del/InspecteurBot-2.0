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
    this.leaderboardChannel = null;
    this.leaderboardRealtimeReady = false;
    this.leaderboardRefreshTimer = null;
    this.leaderboardRefreshPending = false;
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
    if (!this.authenticatedListenerInstalled) {
      window.addEventListener('inspecteurbot:authenticated', event => {
        const user = event.detail && event.detail.user;
        if (user?.id) void this.handleAuthenticatedUser(user);
      });
      this.authenticatedListenerInstalled = true;
    }
    this.applyTheme(window.persistenceEngine.getProfile().settings.theme || 'light');
    this.updateDashboardUI();
    this.loadChallengeLeaderboard();
    this.setupLeaderboardRealtime();
    const refreshLeaderboard = document.getElementById('igt-leaderboard-refresh');
    if (refreshLeaderboard) refreshLeaderboard.addEventListener('click', () => this.loadChallengeLeaderboard());
    const requestedView = new URLSearchParams(window.location.search).get('view');
    if (requestedView === 'missions') this.switchView('view-missions');
  }


  async handleAuthenticatedUser(user) {
    if (!user?.id) return false;
    await window.persistenceEngine.initializeForUser(user);
    if (window.persistenceEngine.userId !== user.id) return false;
    await this.loadAcademyHistory();
    if (window.persistenceEngine.userId !== user.id || window.inspecteurBotAuthUser?.id !== user.id) return false;
    this.lastQuestionId = null;
    this.revisionSessionSeen = new Set();
    this.updateDashboardUI();
    this.loadChallengeLeaderboard();
    if (this.activeView === 'view-revision') this.renderRevisionHome();
    else if (this.activeView === 'view-statistiques') this.renderStatistiquesDetail();
    else if (this.activeView === 'view-missions') this.renderMissionsList();
    else if (this.activeView === 'view-badges') this.renderBadgesOnly();
    else if (this.activeView === 'view-certificats') this.renderCertificatesOnly();
    return true;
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
    } else if (viewId === 'view-revision') {
      this.renderRevisionHome();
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
    if (window.persistenceEngine.userId !== user.id) return false;
    const authProfile = window.inspecteurBotAuthProfile || {};
    const authUser = window.inspecteurBotAuthUser || {};
    const localName = profile.userInfo?.nomComplet && profile.userInfo.nomComplet !== 'Inspecteur / Agent IGT'
      ? profile.userInfo.nomComplet
      : '';
    const displayName = authProfile.display_name || authProfile.nom_complet || authProfile.full_name ||
      authUser.user_metadata?.full_name || localName || 'Agent IGT';
    const correctAnswers = Math.max(0, Number(profile.academyCorrectAnswers || 0), Number(profile.academyPoints || 0));
    // Un point par bonne réponse, tous modes confondus. Les erreurs ne rapportent rien.
    profile.academyCorrectAnswers = correctAnswers;
    profile.academyPoints = correctAnswers;
    window.persistenceEngine.saveProfile(profile);
    const row = {
      user_id: user.id,
      display_name: String(displayName).slice(0, 160),
      current_level: Math.min(7, Math.max(1, Number(profile.niveauActuel || 1))),
      points: correctAnswers,
      correct_answers: correctAnswers,
      answered_questions: Math.max(0, Number(profile.academyAnsweredQuestions || 0)),
      updated_at: new Date().toISOString()
    };
    const { error } = await client.from('ib_academy_progress').upsert(row, { onConflict: 'user_id' });
    if (error) throw error;
    if (!this.leaderboardRealtimeReady && this.activeView === 'view-dashboard') {
      void this.loadChallengeLeaderboard();
    }
    return true;
  }

  async loadAcademyHistory() {
    const client = window.inspecteurBotAuthClient;
    const user = window.inspecteurBotAuthUser;
    if (!client || !user?.id || window.persistenceEngine.userId !== user.id) return false;
    try {
      const { data, error } = await client.from('ib_academy_activity_history')
        .select('id,activity_type,level,question_id,question_text,selected_answer_ids,correct_answer_ids,is_correct,exam_session_id,created_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(2000);
      if (error) throw error;
      // Une réponse réseau retardée d'un ancien compte ne doit jamais être fusionnée
      // dans le profil du compte connecté entre-temps.
      if (window.persistenceEngine.userId !== user.id || window.inspecteurBotAuthUser?.id !== user.id) return false;
      const profile = window.persistenceEngine.getProfile();
      const localHistory = Array.isArray(profile.historique) ? profile.historique : [];
      const cloudIds = new Set((data || []).map(row => String(row.id)));
      const pendingRows = localHistory.filter(item => item && item.id && !cloudIds.has(String(item.id))).map(item => ({
        id: item.id, user_id: user.id, activity_type: item.type === 'EXAMEN' ? 'EXAMEN' : 'FORMATION',
        level: Math.min(7, Math.max(1, Number(item.niveau || 1))), question_id: String(item.questionId || ''),
        question_text: String(item.question || ''), selected_answer_ids: (item.choix || []).map(String),
        correct_answer_ids: (item.bonnes || []).map(String), is_correct: Boolean(item.correcte),
        exam_session_id: item.examSessionId || null, created_at: item.date || new Date().toISOString()
      })).filter(item => typeof item.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.id) && item.question_id && item.question_text);
      for (let offset = 0; offset < pendingRows.length; offset += 100) {
        if (window.persistenceEngine.userId !== user.id || window.inspecteurBotAuthUser?.id !== user.id) return false;
        const { error: backfillError } = await client.from('ib_academy_activity_history').insert(pendingRows.slice(offset, offset + 100));
        if (backfillError && backfillError.code !== '23505') console.warn('Migration de l’historique local non terminée:', backfillError);
      }
      if (window.persistenceEngine.userId !== user.id || window.inspecteurBotAuthUser?.id !== user.id) return false;
      const byId = new Map(localHistory.map(item => [String(item.id), item]));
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
    if (!client || !user?.id || window.persistenceEngine.userId !== user.id || !entry) return false;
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
        .order('correct_answers', { ascending: false })
        .order('current_level', { ascending: false })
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
          const correct = Number(agent.correct_answers || 0);
          const answered = Number(agent.answered_questions || 0);
          const rate = answered > 0 ? Math.round((correct / answered) * 100) : 0;
          detail.textContent = Number(agent.points || 0).toLocaleString('fr-FR') + ' point(s) cumulés · ' + correct + ' bonnes réponses · Niveau ' + Number(agent.current_level || 1) + ' · ' + rate + ' % de réussite';
          identity.append(name, detail);
          const points = document.createElement('span');
          points.className = 'igt-leaderboard-points';
          points.textContent = Number(agent.points || 0).toLocaleString('fr-FR') + ' pts';
          row.append(rank, identity, points);
          list.append(row);
        });
      }
      if (updated) updated.textContent = '1 point par bonne réponse · actualisé à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + (this.leaderboardRealtimeReady ? ' · Direct' : '');
    } catch (error) {
      console.error('Classement Académie indisponible:', error);
      list.innerHTML = '<p class="igt-leaderboard-empty">Impossible de charger le classement Académie. Vérifiez la connexion puis actualisez.</p>';
      if (updated) updated.textContent = 'Actualisation nécessaire';
    } finally {
      this.leaderboardLoading = false;
      if (refresh) { refresh.disabled = false; refresh.textContent = '↻ Actualiser'; }
      if (this.leaderboardRefreshPending) {
        this.leaderboardRefreshPending = false;
        setTimeout(() => this.loadChallengeLeaderboard(), 120);
      }
    }
  }

  setupLeaderboardRealtime() {
    const client = window.inspecteurBotAuthClient;
    if (!client || typeof client.channel !== 'function' || this.leaderboardChannel) return false;
    try {
      this.leaderboardChannel = client.channel('igt-academy-leaderboard-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ib_academy_progress' }, () => {
          clearTimeout(this.leaderboardRefreshTimer);
          this.leaderboardRefreshTimer = setTimeout(() => {
            if (this.leaderboardLoading) {
              this.leaderboardRefreshPending = true;
              return;
            }
            void this.loadChallengeLeaderboard();
          }, 450);
        })
        .subscribe(status => {
          this.leaderboardRealtimeReady = status === 'SUBSCRIBED';
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn('Palmarès en direct indisponible; le bouton Actualiser reste disponible.');
          }
        });
      return true;
    } catch (error) {
      console.warn('Abonnement temps réel du palmarès indisponible:', error);
      return false;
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

    // Objectif quotidien : dix bonnes réponses de formation.
    const todayCorrect = (profile.historique || []).filter(item => {
      if (!item || item.correcte !== true || item.type === 'EXAMEN' || !item.date) return false;
      return new Date(item.date).toDateString() === new Date().toDateString();
    }).length;
    const dailyGoal = 10;
    const dailyPct = Math.min(100, Math.round((todayCorrect / dailyGoal) * 100));
    const dailyCount = document.getElementById('academy-daily-count');
    const dailyFill = document.getElementById('academy-daily-fill');
    const dailyMessage = document.getElementById('academy-daily-message');
    if (dailyCount) dailyCount.textContent = todayCorrect + ' / ' + dailyGoal + ' bonnes réponses';
    if (dailyFill) dailyFill.style.width = dailyPct + '%';
    if (dailyMessage) dailyMessage.textContent = todayCorrect >= dailyGoal
      ? 'Objectif atteint ! Excellent travail. Revenez demain pour garder le rythme.'
      : 'Encore ' + (dailyGoal - todayCorrect) + ' bonne(s) réponse(s) pour atteindre votre objectif du jour.';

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

  exportTrainingReport() {
    const profile = window.persistenceEngine.getProfile();
    const history = Array.isArray(profile.historique) ? profile.historique : [];
    if (!history.length) {
      this.showToast('Aucune activité à exporter pour le moment.', 'error');
      return false;
    }
    const headers = ['Date', 'Activité', 'Niveau', 'Question', 'Réponse(s) choisie(s)', 'Bonne(s) réponse(s)', 'Résultat'];
    const escapeCsv = value => '"' + String(value ?? '').replace(/"/g, '""').replace(/\r/g, ' ').replace(/\n/g, ' ') + '"';
    const rows = history.slice().sort((a,b) => new Date(a.date) - new Date(b.date)).map(item => [
      item.date, item.type, item.niveau, item.question,
      (item.choix || []).join(' | '), (item.bonnes || []).join(' | '),
      item.correcte ? 'Bonne réponse' : 'Réponse incorrecte'
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(escapeCsv).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bilan-academie-igt-' + new Date().toISOString().slice(0,10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('Votre bilan de formation a été exporté.', 'success');
    return true;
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
    const profile=window.persistenceEngine.getProfile(),requested=Number(levelNum),current=Number(profile.niveauActuel||1);
    if(!Number.isInteger(requested)||requested>current||requested<1){this.showToast("Ce niveau est verrouillé. Seul l’examen de passage réussi permet de débloquer le niveau suivant.","error");return false;}
    profile.grade=window.niveauEngine.getLevelInfo(current).grade;
    window.persistenceEngine.saveProfile(profile);
    this.switchView('view-formation');
    return true;
  }

  refillExamLivesAndResume() {
    const profile = window.persistenceEngine.getProfile();
    const current = Number(profile.examenVies ?? 0);
    const maximum = Math.max(1, Number(profile.maxExamenVies ?? 5));
    if (current >= maximum) {
      this.showToast("Vos vies d’examen sont déjà au maximum.", "info");
      return false;
    }
    // Recharge exclusivement les vies d’examen, sans toucher à la formation.
    window.rewardEngine.refillLives(profile, 'examen');
    this.updateLivesSettingsUI();
    this.switchView('view-examens');
    this.startOfficialExam();
    return true;
  }
  updateLivesSettingsUI() {
    const profile = window.persistenceEngine.getProfile();
    const training = Math.max(0, Number(profile.vies ?? 5));
    const trainingMax = Math.max(1, Number(profile.maxVies ?? 5));
    const exam = Math.max(0, Number(profile.examenVies ?? 5));
    const examMax = Math.max(1, Number(profile.maxExamenVies ?? 5));
    const trainingLabel = document.getElementById('settings-lives-count');
    const trainingButton = document.getElementById('settings-refill-lives');
    const examLabel = document.getElementById('settings-exam-lives-count');
    const examButton = document.getElementById('settings-refill-exam-lives');
    if (trainingLabel) trainingLabel.textContent = training + ' / ' + trainingMax + ' vies';
    if (trainingButton) {
      trainingButton.disabled = training >= trainingMax;
      trainingButton.textContent = training >= trainingMax ? '❤️ Vies de formation au maximum' : '🔄 Récupérer ' + trainingMax + ' vies de formation';
    }
    if (examLabel) examLabel.textContent = exam + ' / ' + examMax + ' vies';
    if (examButton) {
      examButton.disabled = exam >= examMax;
      examButton.textContent = exam >= examMax ? '❤️ Vies d’examen au maximum' : '🔄 Récupérer ' + examMax + ' vies d’examen';
    }
  }


  renderRevisionHome() {
    const profile = window.persistenceEngine.getProfile();
    const container = document.getElementById('revision-question-container');
    if (!container) return;
    const level = Number(profile.niveauActuel || 1);
    const candidates = window.revisionEngine.getRevisionCandidates(this.questionBank, profile, level);
    const failed = candidates.filter(q => Number(profile.questions?.[String(q.id)]?.mauvaises || 0) > 0).length;
    container.innerHTML = `
      <div class="glass-card" style="margin-top:1rem">
        <div style="display:flex;align-items:center;gap:.75rem;flex-wrap:wrap;justify-content:space-between">
          <div><strong>Votre programme de révision</strong><p style="margin:.35rem 0 0;color:var(--text-muted)">Niveau ${level} · ${candidates.length} question(s) à revoir · ${failed} avec erreur(s) antérieure(s).</p></div>
          <span style="background:rgba(245,158,11,.12);padding:.45rem .7rem;border-radius:20px">${candidates.length ? 'Révision disponible' : 'À alimenter'}</span>
        </div>
        <p style="color:var(--text-muted);margin:.8rem 0 0">Les questions échouées et les compétences insuffisamment maîtrisées sont proposées en priorité. Chaque réponse met à jour votre progression personnelle.</p>
      </div>`;
  }

  startRevisionSession() {
    this.revisionSessionSeen = new Set();
    this.revisionSessionAnswered = 0;
    this.revisionSessionCorrect = 0;
    this.loadNextRevisionQuestion();
  }

  loadNextRevisionQuestion() {
    const profile = window.persistenceEngine.getProfile();
    const container = document.getElementById('revision-question-container');
    if (!container) return;
    if (Number(profile.vies ?? 5) <= 0) {
      container.innerHTML = `<div class="glass-card" style="text-align:center;padding:2rem"><h3>Vos vies de formation sont épuisées</h3><p>Récupérez vos vies dans les paramètres. Votre historique et vos acquis sont conservés.</p><button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">Ouvrir les paramètres</button></div>`;
      return;
    }
    const seen = Array.from(this.revisionSessionSeen || []);
    const next = window.revisionEngine.selectNextRevisionQuestion(this.questionBank, profile, profile.niveauActuel, seen);
    if (!next) {
      const total = Number(this.revisionSessionAnswered || 0);
      const correct = Number(this.revisionSessionCorrect || 0);
      const available = window.revisionEngine.getRevisionCandidates(this.questionBank, profile, profile.niveauActuel).length;
      container.innerHTML = `
        <div class="glass-card" style="text-align:center;padding:2rem">
          <div style="font-size:2.5rem">📚</div><h2>${total ? 'Session de révision terminée' : 'Aucune révision prioritaire'}</h2>
          ${total ? `<p>${correct} bonne(s) réponse(s) sur ${total} question(s) révisée(s), soit ${Math.round(correct/total*100)} %.</p>` : '<p>Répondez d’abord à quelques questions de formation. Les erreurs et les notions non maîtrisées apparaîtront automatiquement ici.</p>'}
          <p style="color:var(--text-muted)">Questions encore à revoir : ${available}.</p>
          <button class="btn-gold" onclick="window.interfaceEngine.startRevisionSession()">Recommencer la révision</button>
          <button class="btn-glass" onclick="window.interfaceEngine.switchView('view-formation')">Aller à la formation</button>
        </div>`;
      return;
    }
    this.revisionSessionSeen.add(String(next.id));
    window.quizEngine.loadQuestion(next, container, () => {
      const correctIds = Array.isArray(next.bonne) ? next.bonne.map(String) : [];
      const selected = (window.quizEngine.selectedOptionIds || []).map(String);
      const isCorrect = selected.length === correctIds.length && selected.every(id => correctIds.includes(id));
      this.revisionSessionAnswered = Number(this.revisionSessionAnswered || 0) + 1;
      if (isCorrect) this.revisionSessionCorrect = Number(this.revisionSessionCorrect || 0) + 1;
      this.loadNextRevisionQuestion();
    });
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
    if (Number(profile.examenVies ?? 5) <= 0) {
      const container = document.getElementById('exam-question-container');
      if (container) container.innerHTML = `<div class="glass-card" style="text-align:center;padding:2.5rem 1.5rem;"><div style="font-size:3rem">💔</div><h2>Vos vies d’examen sont épuisées</h2><p style="color:var(--text-muted);margin:1rem 0;">La session est arrêtée automatiquement. Vos réponses et vos points acquis sont conservés. Ouvrez les Paramètres pour recharger immédiatement vos vies d’examen.</p><button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">⚙️ Recharger mes vies d’examen dans les Paramètres</button></div>`;
      return;
    }
    const session = window.examinationEngine.startExam(this.questionBank, profile, profile.niveauActuel);

    if (!session) {
      const shortage = window.examinationEngine.lastShortage;
      const detail = shortage?.code && shortage?.fiches && shortage?.autres
        ? `Niveau ${shortage.niveau} — Code du Travail ${shortage.code.available}/${shortage.code.required}, fiches ${shortage.fiches.available}/${shortage.fiches.required}, autres ${shortage.autres.available}/${shortage.autres.required}.`
        : `Niveau ${shortage?.niveau || profile.niveauActuel} — banque de questions insuffisante.`;
      this.showToast(shortage ? detail : "Impossible de démarrer l'examen.", "error");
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
              ? `Examen interrompu automatiquement : vos vies d’examen sont épuisées. ${res.bonnes} bonne(s) réponse(s) sur ${res.questions}. Vos acquis et vos points sont conservés. Rechargez vos vies d’examen dans les Paramètres pour reprendre.`
              : `Vous avez obtenu ${res.bonnes} bonne(s) réponse(s) sur ${res.questions}. Le seuil de validation est de 80 %. Révisez vos difficultés puis présentez une nouvelle tentative.`)
          }
        </p>
        <div style="display:flex; justify-content:center; gap:1rem;">
          <button class="btn-glass" onclick="window.interfaceEngine.switchView('view-dashboard')">Tableau de Bord</button>
          ${res.reussi ? (window.certificationEngine.isEligible(window.persistenceEngine.getProfile()) ? `<button class="btn-gold" onclick="window.interfaceEngine.switchView('view-certificats')">📜 Télécharger mon attestation finale</button>` : `<button class="btn-gold" onclick="window.interfaceEngine.switchView('view-dashboard')">✓ Consulter ma progression</button>`) : (res.viesEpuisees ? `<button class="btn-gold" onclick="window.interfaceEngine.switchView('view-settings')">⚙️ Recharger mes vies d’examen maintenant</button>` : `<button class="btn-gold" onclick="window.interfaceEngine.startOfficialExam()">🔄 Réessayer L'Examen</button>`)}
        </div>
      </div>
    `;
  }

  renderMissionsList() {
    const c=document.getElementById('missions-list-container'); if(!c)return;
    const p=window.persistenceEngine.getProfile(), ms=window.missionEngine.getMissions(), rs=p.missions||[];
    const done=rs.filter(x=>x.terminee).length, steps=rs.reduce((n,x)=>n+(x.etapesRepondues||[]).length,0);
    const sectors=[...new Set(ms.map(x=>x.secteur))],categories=[...new Set(ms.map(x=>x.categorie).filter(Boolean))];
    c.innerHTML='<div class="glass-card"><span class="badge-level-pill">ACADÉMIE IGT · PARCOURS PRATIQUE</span><h2>🎯 Centre professionnel des missions d’inspection</h2><p style="color:var(--text-muted)">400 simulations réparties en 20 catégories pédagogiques et 20 secteurs d’activité. Entraînez-vous sur les contrôles d’établissement, les fiches, la réglementation, l’éthique, l’intégrité et la coordination des équipes terrain.</p><div class="dashboard-grid"><div class="glass-card"><strong>'+done+'/'+ms.length+'</strong><small> Simulations terminées</small></div><div class="glass-card"><strong>'+steps+'</strong><small> Étapes distinctes répondues</small></div><div class="glass-card"><strong>'+(ms.length-done)+'</strong><small> Simulations restantes</small></div></div><div class="dashboard-grid"><div><label for="mission-category-filter">Catégorie de mission</label><select id="mission-category-filter" style="width:100%;padding:12px;background:var(--bg-card);color:var(--text-main)"><option value="">Toutes les catégories</option>'+categories.map(x=>'<option>'+x+'</option>').join('')+'</select></div><div><label for="mission-sector-filter">Secteur d’activité</label><select id="mission-sector-filter" style="width:100%;padding:12px;background:var(--bg-card);color:var(--text-main)"><option value="">Tous les secteurs</option>'+sectors.map(x=>'<option>'+x+'</option>').join('')+'</select></div></div><div id="mission-next-preview" class="glass-card" style="margin:1rem 0">Préparation de la simulation aléatoire…</div><button class="btn-gold" id="mission-start-random" style="width:100%;justify-content:center">▶ DÉMARRER UNE SIMULATION</button><p style="color:var(--text-muted);font-size:.82rem">Chaque simulation comporte exactement 10 étapes : 5 questions de contrôle liées à l’établissement (dont les fiches F01 à S07 et le contrôle F02) et 5 questions transversales sur l’éthique, les sanctions, la prévention de la corruption, les relations professionnelles et le travail en équipe. Une bonne réponse valide l’étape et passe automatiquement à la suivante ; une erreur affiche la correction.</p></div>';
    const select=document.getElementById('mission-sector-filter'),cat=document.getElementById('mission-category-filter'),preview=document.getElementById('mission-next-preview'),btn=document.getElementById('mission-start-random');
    const pick=()=>{const sector=select.value,category=cat.value;let pool=ms.filter(m=>(!sector||m.secteur===sector)&&(!category||m.categorie===category)&&!rs.find(r=>r.id===m.id&&r.terminee));if(!pool.length)pool=ms.filter(m=>(!sector||m.secteur===sector)&&(!category||m.categorie===category));this.pendingMission=pool[Math.floor(Math.random()*pool.length)]||null;preview.textContent=this.pendingMission?this.pendingMission.entreprise+' · '+this.pendingMission.secteur+' · '+this.pendingMission.categorie+' · '+this.pendingMission.effectif+' travailleurs — '+this.pendingMission.titre:'Aucune simulation disponible.';btn.disabled=!this.pendingMission;};
    select.addEventListener('change',pick);cat.addEventListener('change',pick);btn.addEventListener('click',()=>{if(this.pendingMission)this.runMission(this.pendingMission.id);});pick();
  }
  runMission(id){const m=window.missionEngine.getMissionById(id);if(!m)return;this.activeMissionId=id;this.activeMissionStep=0;this.renderMissionStep();}
  renderMissionStep(feedback=''){const m=window.missionEngine.getMissionById(this.activeMissionId),c=document.getElementById('missions-list-container');if(!m||!c)return;const st=m.etapes[this.activeMissionStep];c.innerHTML='<div class="glass-card"><span class="badge-level-pill">'+m.secteur+'</span><h3>'+m.entreprise+'</h3><p>'+m.titre+' · '+m.effectif+' travailleurs</p><p style="color:var(--text-muted)">Motif : '+m.motif+'</p><p>Étape '+(this.activeMissionStep+1)+'/'+m.etapes.length+'</p><div style="height:8px;background:var(--border-glass);border-radius:99px;overflow:hidden;margin:.5rem 0 1rem"><div style="height:100%;width:'+Math.round(((this.activeMissionStep+1)/m.etapes.length)*100)+'%;background:var(--accent-gold);border-radius:99px"></div></div><p style="font-size:.8rem;color:var(--text-muted)">10 étapes par simulation · 5 contrôles liés à l’établissement · 5 compétences transversales</p>'+(feedback?'<div role="status" aria-live="polite" class="glass-card">'+feedback+'</div>':'')+'<h3>'+st.question+'</h3><div class="options-grid">'+st.choix.map(x=>'<button class="option-card" onclick="window.interfaceEngine.submitMissionChoice(\''+m.id+'\','+this.activeMissionStep+',\''+x.id+'\')">'+x.texte+'</button>').join('')+'</div><button class="btn-glass" onclick="window.interfaceEngine.renderMissionsList()">← Retour au centre des missions</button></div>';}
  submitMissionChoice(id,index,choice){const m=window.missionEngine.getMissionById(id);if(!m||index!==this.activeMissionStep)return;const st=m.etapes[index],ok=window.missionEngine.evaluateStep(id,index,choice),p=window.persistenceEngine.getProfile();window.missionEngine.recordAnswer(p,id,ok,index);window.persistenceEngine.saveProfile(p);if(!ok){const answer=st.choix.find(x=>st.bonne.includes(x.id));this.renderMissionStep('❌ MAUVAISE RÉPONSE. Réponse attendue : '+answer.texte+'. '+st.expl+' Réessayez cette étape.');this.showToast('Réponse incorrecte : consultez la correction.','error');this.renderStatistiquesDetailIfVisible();return;}if(index+1<m.etapes.length){this.activeMissionStep++;this.renderMissionStep('✅ BONNE RÉPONSE ! Étape validée. '+st.expl);this.showToast('Bonne réponse ! Étape suivante.','success');this.renderStatistiquesDetailIfVisible();return;}window.missionEngine.completeMission(p,id,m.etapes.length);window.persistenceEngine.saveProfile(p);this.lastMissionId=id;this.updateDashboardUI();const next=window.missionEngine.getNextMission(p,id);const c=document.getElementById('missions-list-container');c.innerHTML='<div class="glass-card" style="text-align:center"><h2>🎉 Simulation terminée</h2><p>'+m.entreprise+' — '+m.titre+'</p><p>Les 10 étapes ont été validées : 5 contrôles liés à l’établissement et 5 compétences transversales. Votre progression est enregistrée.</p><button class="btn-gold" onclick="window.interfaceEngine.runMission(\''+(next?next.id:'')+'\')">▶ Simulation suivante</button><button class="btn-glass" onclick="window.interfaceEngine.renderMissionsList()">Centre des missions</button></div>';this.renderStatistiquesDetailIfVisible();}
  renderStatistiquesDetailIfVisible(){if(this.activeView==='view-statistiques')this.renderStatistiquesDetail();}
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
    const completion = window.certificationEngine.getCompletion(profile);

    if (!completion.eligible) {
      const levels = window.niveauEngine.levels;
      const rows = levels.map((level, index) => {
        const exam = completion.exams[index];
        return '<div class="aigt-gate-level ' + (exam ? 'is-done' : 'is-pending') + '">' +
          '<span class="aigt-gate-status">' + (exam ? '✓' : '○') + '</span>' +
          '<span><strong>Niveau 0' + level.niveau + ' — ' + level.grade + '</strong><small>' +
          (exam ? 'Examen validé · ' + Number(exam.score) + ' %' : 'Examen de passage non encore validé (seuil requis : 80 %)') +
          '</small></span><span class="aigt-gate-state">' + (exam ? 'VALIDÉ' : 'À FAIRE') + '</span></div>';
      }).join('');
      container.innerHTML = '<section class="aigt-certificate-gate glass-card">' +
        '<div class="aigt-gate-icon">📜</div><span class="badge-level-pill">ACADÉMIE IGT · CONDITION DE DÉLIVRANCE</span>' +
        '<h2>Attestation de réussite intégrale</h2>' +
        '<p class="aigt-gate-lead">Cette attestation récompense l’achèvement complet du parcours pédagogique. Elle ne peut être délivrée qu’après la validation des sept examens officiels de passage.</p>' +
        '<div class="aigt-gate-progress"><strong>' + completion.completed + ' / 7</strong><span>examens de niveau validés</span></div>' +
        '<div class="aigt-gate-levels">' + rows + '</div>' +
        '<p class="aigt-gate-note">Les tentatives échouées, les examens interrompus et les résultats inférieurs à 80 % ne sont pas pris en compte. La réussite du dernier niveau est également obligatoire.</p>' +
        '<button class="btn-gold" type="button" onclick="window.interfaceEngine.switchView(&quot;view-examens&quot;)">Continuer mon parcours →</button></section>';
      return;
    }

    const certificate = window.certificationEngine.getOrCreateCertificate(profile);
    if (!certificate) {
      container.innerHTML = '<div class="glass-card">Impossible de vérifier les résultats du parcours. Actualisez puis réessayez.</div>';
      return;
    }
    container.innerHTML = '<div class="aigt-certificate-toolbar"><div>' +
      '<span class="badge-level-pill">✓ PARCOURS INTÉGRALEMENT VALIDÉ</span><h2>Votre attestation de réussite</h2>' +
      '<p>Votre parcours de sept niveaux est achevé. Téléchargez votre document en PDF au format A4 paysage.</p></div>' +
      '<button class="btn-gold aigt-cert-download" type="button" onclick="window.interfaceEngine.downloadCertificatePDF()">⬇ Télécharger le PDF A4</button></div>' +
      window.certificationEngine.generateCertificateHTML(certificate) +
      '<p class="aigt-cert-help">Conservez ce document. Sa référence permet d’identifier l’attestation dans votre espace Académie IGT.</p>';
  }

  async downloadCertificatePDF() {
    const profile = window.persistenceEngine.getProfile();
    const certificate = window.certificationEngine.getOrCreateCertificate(profile);
    const element = document.getElementById('printable-certificate');
    if (!certificate || !window.certificationEngine.isEligible(profile) || !element) {
      this.showToast("L’attestation PDF est réservée aux agents ayant validé les sept examens.", "error");
      return false;
    }
    const button = document.querySelector('.aigt-cert-download');
    if (button) { button.disabled = true; button.textContent = 'Préparation du PDF…'; }
    try {
      if (typeof window.html2pdf !== 'function') {
        window.print();
        this.showToast("Utilisez « Enregistrer au format PDF » dans la fenêtre d’impression.", "info");
        return false;
      }
      element.classList.add('pdf-render');
      const options = {
        margin: 0,
        filename: 'Attestation-Academie-IGT-' + certificate.numero + '.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
      };
      await window.html2pdf().set(options).from(element).save();
      this.showToast("Votre attestation A4 a été téléchargée.", "success");
      return true;
    } catch (error) {
      console.error("Échec de génération du PDF de l’attestation :", error);
      this.showToast("Le téléchargement PDF a échoué. Réessayez ou utilisez l’impression PDF.", "error");
      return false;
    } finally {
      element.classList.remove('pdf-render');
      if (button) { button.disabled = false; button.textContent = '⬇ Télécharger le PDF A4'; }
    }
  }

  renderStatistiquesDetail(){
    const p=window.persistenceEngine.getProfile(),c=document.getElementById('stats-detail-grid');if(!c)return;
    const history=Array.isArray(p.historique)?p.historique:[],qs=Object.values(p.questions||{}),ex=Array.isArray(p.examens)?p.examens:[],ms=Array.isArray(p.missions)?p.missions:[];
    const training=history.filter(x=>x.questionId&&(x.type==='FORMATION'||!x.type));
    const examAnswers=history.filter(x=>x.questionId&&x.type==='EXAMEN');
    const sum=(a,k)=>a.reduce((n,x)=>n+Math.max(0,Number(x[k]||0)),0);
    const trainingTotal=training.length||sum(qs,'vues'),trainingGood=training.length?training.filter(x=>x.correcte===true).length:sum(qs,'bonnes'),trainingBad=training.length?training.filter(x=>x.correcte===false).length:sum(qs,'mauvaises');
    const total=trainingTotal+examAnswers.length,good=trainingGood+examAnswers.filter(x=>x.correcte===true).length,bad=trainingBad+examAnswers.filter(x=>x.correcte===false).length;
    const done=ms.filter(x=>x.terminee).length,steps=ms.reduce((n,x)=>n+(Array.isArray(x.etapesRepondues)?x.etapesRepondues.length:0),0),secs=Math.max(0,Number(p.statistiques?.tempsTotal||0)),passed=ex.filter(x=>x.reussi===true).length,failed=ex.filter(x=>x.reussi!==true).length,examSeconds=ex.reduce((n,x)=>n+Math.max(0,Number(x.temps||0)),0),examAverage=ex.length?Math.round(examSeconds/ex.length):0;
    const levels=(window.niveauEngine?.levels||[]).map(l=>{const pool=(this.questionBank||[]).filter(q=>Number(q.niveau)===l.niveau&&(!q.source||q.source==='FORMATION'));const seen=pool.filter(q=>Number(p.questions?.[q.id]?.vues||0)>0).length;return {l,seen,pct:pool.length?Math.round(seen/pool.length*100):0};});
    const metrics=[['Questions traitées',total],['Bonnes réponses',good],['Erreurs',bad],['Taux de réussite',(total?Math.round(good/total*100):0)+'%'],['Maîtrise globale',Number(p.statistiques?.maitriseGlobale||0)+'%'],['Temps de formation enregistré',Math.floor(secs/3600)+' h '+Math.floor(secs%3600/60)+' min'],['Temps total consacré aux examens',Math.floor(examSeconds/3600)+' h '+Math.floor(examSeconds%3600/60)+' min'],['Durée moyenne par examen',Math.floor(examAverage/60)+' min '+(examAverage%60)+' s'],['Examens réussis',passed],['Examens échoués',failed],['Missions terminées',done+' / '+(window.missionEngine?.getMissions().length||0)],['Étapes de mission répondues',steps]];
    c.innerHTML='<style>#stats-detail-grid .stats-metric{display:flex;flex-direction:column;justify-content:space-between;min-height:150px;color:var(--text-main)!important}#stats-detail-grid .stats-metric h3,#stats-detail-grid .stats-metric .card-value,#stats-detail-grid .stats-metric small{color:var(--text-main)!important;-webkit-text-fill-color:var(--text-main)!important;background:none!important}#stats-detail-grid .stats-metric h3{font-size:.95rem;font-weight:800;line-height:1.4;margin:0 0 1rem}#stats-detail-grid .stats-metric .card-value{font-size:1.9rem;font-weight:900;line-height:1.2}#stats-detail-grid .stats-clickable{font:inherit;cursor:pointer;border-radius:12px}#stats-detail-grid .stats-wide{grid-column:1/-1;color:var(--text-main)!important}#stats-detail-grid .stats-wide h3,#stats-detail-grid .stats-wide p{color:var(--text-main)!important;-webkit-text-fill-color:var(--text-main)!important}</style>'+
    metrics.map((x,i)=>'<div class="glass-card stats-metric">'+(i===2?'<button class="stats-clickable" style="border:0;background:transparent;text-align:left;width:100%;padding:0" onclick="window.interfaceEngine.renderStatistiquesErrors()">':'')+'<h3>'+x[0]+(i===2?' ↗':'')+'</h3><div class="card-value">'+x[1]+'</div>'+(i===2?'<small>Consulter uniquement les erreurs</small></button>':'')+'</div>').join('')+
    '<div class="glass-card stats-wide"><h3>Progression par niveau</h3>'+levels.map(x=>'<p><strong>Niveau '+x.l.niveau+' — '+x.l.grade+'</strong> : '+x.seen+' / '+x.l.formationReq+' questions consultées ('+x.pct+'%)</p>').join('')+'</div>'+
    '<div class="glass-card stats-wide"><h3>Historique des examens</h3>'+(ex.length?ex.slice(0,10).map(x=>'<p>Niveau '+Number(x.niveau||1)+' · '+Number(x.score||0)+'% — '+(x.reussi?'Réussi':'Échoué')+' · '+(x.date||'Date non précisée')+'</p>').join(''):'<p>Aucun examen enregistré.</p>')+'</div>'+
    '<div class="glass-card stats-wide"><h3>Activité des missions</h3><p>'+done+' simulation(s) terminée(s), '+steps+' étape(s) distincte(s) traitée(s).</p></div><div id="stats-errors-panel" class="glass-card stats-wide" style="display:none"></div>';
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
        const selected = q ? q.choix.filter(choice => (item.choix || []).map(String).includes(String(choice.id))).map(choice=>choice.texte) : (item.choix || []).map(String);
        const correct = q ? q.choix.filter(choice => (item.bonnes || []).map(String).includes(String(choice.id))).map(choice=>choice.texte) : (item.bonnes || []).map(String);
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
