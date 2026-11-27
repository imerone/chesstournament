// ============================================================================
// RUSSIAN LOCALIZATION - Полная русская локализация
// ============================================================================
// 
// CRITICAL: Every interface element, report, and document MUST be in Russian.
// No English allowed anywhere in the user-facing application.
// ============================================================================

import { RU_PARITY_PATCH, mergeLocaleTrees } from './v3Parity'
import { V31_RU_PATCH } from './v31Enhancements'

const baseRu = {
  // ===========================================================================
  // APPLICATION
  // ===========================================================================
  app: {
    name: 'Curius',
    version: 'Версия 3.0',
  },

  // ===========================================================================
  // NAVIGATION
  // ===========================================================================
  nav: {
    home: 'Главная',
    dashboard: 'Обзор',
    global: 'Общие',
    tournament: 'Турнир',
    liveWindows: 'Прямая трансляция',
    tournaments: 'Турниры',
    tournamentSetup: 'Настройка турнира',
    teams: 'Команды',
    players: 'Игроки',
    rounds: 'Туры',
    standings: 'Таблица',
    reports: 'Отчеты',
    settings: 'Настройки',
    help: 'Помощь',
    exit: 'Выход',
  },

  // ===========================================================================
  // TOURNAMENT SETUP
  // ===========================================================================
  tournament: {
    title: 'Настройка турнира',
    name: 'Название турнира',
    namePlaceholder: 'Введите название турнира',
    description: 'Описание',
    descriptionPlaceholder: 'Введите описание турнира',
    venue: 'Место проведения',
    venuePlaceholder: 'Введите место проведения',
    date: 'Дата',
    arbiter: 'Главный судья',
    arbiterPlaceholder: 'ФИО главного судьи',
    organization: 'Организация',
    organizationName: 'Название организации',
    organizationPlaceholder: 'Введите название организации',
    numberOfTeams: 'Количество команд',
    system: 'Система розыгрыша',
    roundRobin: 'Круговая (Бергер)',

    // Black Handicap
    blackHandicap: 'Компенсация чёрным (БХ)',
    enableBlackHandicap: 'Включить компенсацию чёрным',
    pointsForBlack: 'Очков за игру чёрными',
    blackHandicapDescription: 'Компенсация за игру чёрными фигурами',

    selectTeams: 'Выберите команды',
    selectedTeams: 'Выбранные команды',
    selectAllTeams: 'Выбрать все',
    deselectAllTeams: 'Снять выбор',
    create: 'Создать турнир',
    update: 'Обновить турнир',
    delete: 'Удалить турнир',
    noTournament: 'Турнир не создан',
    noTournaments: 'Нет турниров',
    createFirst: 'Создайте турнир, чтобы начать работу',
    enterTournament: 'Войти в турнир',
    // Format
    format: 'Формат турнира',
    formatRoundRobin: 'Круговая система',
    formatSwiss: 'Швейцарская система',
    // Swiss settings
    swissSettings: 'Настройки швейцарской системы',
    swissRounds: 'Количество туров',
    swissWinPoints: 'Очки за победу',
    swissDrawPoints: 'Очки за ничью',
    swissAvoidRematches: 'Избегать повторных встреч',
    swissColorBalance: 'Баланс цвета',
    swissByePoints: 'Очки за бай',
    swissGenerateNextRound: 'Сгенерировать следующий тур',
    swissRoundSheet: 'Печать протокола тура',
    swissAutoRounds: 'Рекомендуемое кол-во туров',
    swissScoring: 'Подсчёт очков',
    roundRobinDesc: 'Каждая команда играет со всеми остальными командами',
    doubleRoundRobinDesc: 'Каждая команда играет дважды (дома и в гостях)',
    swissDesc: 'Жеребьёвка по очкам каждый тур, меньше туров',
    doubleSwissDesc: 'Двойная швейцарка для более глубокого соревнования',
    formatKnockout: 'Олимпийская система',
    knockoutDesc: 'Одиночная или двойная элиминация',
    formatCustom: 'Ручная жеребьёвка',
    customDesc: 'Определите свои собственные пары вручную',
    // Round Robin options
    singleCycle: 'Однокруговая',
    doubleCycle: 'Двухкруговая',
    // Knockout options
    singleElim: 'Одиночная элиминация',
    doubleElim: 'Двойная элиминация',
    bracketReset: 'Перезагрузка в гранд-финале',
    seeding: 'Рассеивание',
    seedByOrder: 'По порядку регистрации',
    seedRandom: 'Случайное',
    // Swiss options
    doubleSwiss: 'Двойная швейцарка (2× туров)',
  },

  // ===========================================================================
  // TEAM MANAGEMENT
  // ===========================================================================
  team: {
    title: 'Управление командами',
    subtitle: 'Управление участвующими командами, составами и кодами.',
    name: 'Название команды',
    namePlaceholder: 'Полное название команды',
    code: 'Код команды',
    codePlaceholder: 'например, NRX',
    add: 'Добавить команду',
    edit: 'Изменить команду',
    delete: 'Удалить команду',
    noTeams: 'Команды не найдены',
    addFirst: 'Добавьте свою первую команду, чтобы начать.',
    noPlayers: 'Игроки не назначены',
    manageRoster: 'Управление составом',
    created: 'Команда успешно создана',
    updated: 'Команда успешно обновлена',
    deleted: 'Команда успешно удалена',
    duplicateName: 'Название команды уже существует',
    duplicateCode: 'Код команды уже существует',
    allRosters: 'Все составы',
    withPlayers: 'С игроками',
    emptyRoster: 'Пустые составы',
    sortByName: 'Сортировать по имени',
    sortByCode: 'Сортировать по коду',
    sortByPlayers: 'Сортировать по игрокам',
    captain: 'Капитан',
  },

  // ===========================================================================
  // PLAYER MANAGEMENT
  // ===========================================================================
  player: {
    title: 'Управление игроками',
    subtitle: 'Назначайте игроков в команды и управляйте позициями на досках.',
    add: 'Добавить игрока',
    edit: 'Изменить игрока',
    delete: 'Удалить игрока',
    name: 'Имя игрока',
    namePlaceholder: 'Введите полное имя игрока',
    team: 'Команда',
    selectTeam: 'Выберите команду',
    deskNumber: 'Номер доски',
    deskHint: 'Назначение доски (1-20)',
    noPlayers: 'Игроки не найдены',
    addFirst: 'Добавьте своего первого игрока, чтобы начать.',
    created: 'Игрок успешно создан',
    updated: 'Игрок успешно обновлен',
    deleted: 'Игрок успешно удалена',
    deskTaken: 'Эта доска уже назначена другому игроку',
    selectTeamFirst: 'Пожалуйста, выберите команду перед добавлением игроков',
    sortByBoard: 'Сортировать по доске',
  },

  // ===========================================================================
  // ROUND MANAGEMENT
  // ===========================================================================
  round: {
    title: 'Туры',
    currentRound: 'Текущий тур',
    round: 'Тур',
    roundN: 'Тур №',
    previousRound: 'Предыдущий тур',
    nextRound: 'Следующий тур',
    lockRound: 'Закрыть тур',
    unlockRound: 'Открыть тур',
    generateRounds: 'Сгенерировать туры',
    clearRounds: 'Очистить туры',
    startTime: 'Время начала',
    status: 'Статус',
    locked: 'Закрыт',
    active: 'Активен',
    noRounds: 'Туры не сгенерированы',
    generateFirst: 'Сгенерируйте туры для начала',
    roundLocked: 'Тур закрыт для редактирования',
    confirmUnlock: 'Вы уверены, что хотите открыть этот тур?',
  },

  // ===========================================================================
  // MATCH & GAME
  // ===========================================================================
  match: {
    match: 'Матч',
    vs: 'против',
    bye: 'БАЙ',
    byeDescription: 'Команда отдыхает в этом туре',
    score: 'Счёт',
    noGames: 'Нет партий',
    home: 'Хозяева',
    away: 'Гости',
  },

  game: {
    game: 'Партия',
    desk: 'Доска',
    deskN: 'Доска №',
    white: 'Белые',
    black: 'Чёрные',
    result: 'Результат',
    enterResult: 'Внести результат',
    clearResult: 'Очистить результат',
    noResult: 'Результат не внесён',
    whiteA: 'Белые (A)', // Added
    blackB: 'Чёрные (B)', // Added
    playerSignature: 'Подпись судьи', // Added
  },

  // ===========================================================================
  // RESULTS
  // ===========================================================================
  result: {
    whiteWins: 'Победа белых (1-0)',
    blackWins: 'Победа чёрных (0-1)',
    draw: 'Ничья (½-½)',
    doubleForfeit: 'Обоюдная неявка (0-0)',
    whiteForfeit: 'Неявка белых (−/+)',
    blackForfeit: 'Неявка чёрных (+/−)',

    // Short forms
    '1-0': '1-0',
    '0-1': '0-1',
    '0.5-0.5': '½-½',
    '0-0': '0-0',
    '+/-': '+/−',
    '-/+': '−/+',
  },

  // ===========================================================================
  // STANDINGS
  // ===========================================================================
  standings: {
    title: 'Турнирная таблица',
    teamStandings: 'Командный зачет',
    individualStandings: 'Личный зачет',
    deskStandings: 'Зачет по доскам',
    deskN: 'Доска №',

    // Columns
    rank: '№',
    team: 'Команда',
    player: 'Игрок',
    played: 'И',
    won: 'В',
    drawn: 'Н',
    lost: 'П',
    wins: 'Победы',
    draws: 'Ничьи',
    losses: 'Поражения',

    // Points
    matchPoints: 'Очки за матчи',
    matchPointsShort: 'ОЗ',
    boardPoints: 'Очки за доски',
    boardPointsShort: 'ДЗ',
    gamePoints: 'Игровые очки',
    points: 'Очки',
    score: 'Счёт',
    pts: 'Очки',

    // Tiebreakers
    tiebreaks: 'Дополнительные показатели',
    sonnebornBerger: 'Зоннеборн-Бергер',
    sonnebornBergerShort: 'ЗБ',
    buchholz: 'Бухгольц',
    buchholzShort: 'Бух',
    directEncounter: 'Личная встреча',

    // BH
    withBH: 'С компенсацией',
    withoutBH: 'Без компенсации',
    bhEarned: 'Заработано БХ',

    noData: 'Нет данных для отображения',
  },

  // ===========================================================================
  // REPORTS & EXPORT
  // ===========================================================================
  reports: {
    title: 'Отчёты',
    export: 'Экспорт',
    import: 'Импорт',
    print: 'Печать',
    pdfTitle: 'PDF Отчёты', // Added
    pdfDescription: 'Генерация профессиональных PDF-отчётов с полной поддержкой кириллицы. Все документы соответствуют турнирным стандартам.', // Added
    protocols: 'Протоколы туров',

    // Status messages
    fullReportCreated: 'Отчёт о турнире создан успешно',
    roundSheetCreated: 'Бланк тура создан успешно',
    protocolsCreated: 'Протоколы созданы успешно',
    saveError: 'Не удалось сохранить файл',
    genError: 'Ошибка при создании отчёта',
    checkCompletion: 'Проверка завершения турнира',
    readyForReport: 'Турнир готов к финальному отчёту',
    incompleteResults: 'Результаты турнира неполны',
    allSettled: 'Все матчи во всех турах полностью завершены.',
    missingResults: 'В некоторых матчах всё еще отсутствуют результаты или они продолжаются.',
    pendingMatches: 'Ожидающие матчи',
    completed: 'Завершено',
    matches: 'Матчей',
    generateReport: 'Создать отчёт',
    roundSheet: 'Бланк тура',
    fullTournamentReport: 'Полный отчёт о турнире',
    boardResultsReport: 'Итоговая таблица (по доскам)',
    downloadPDF: 'Скачать PDF',
    saveAsPDF: 'Сохранить как PDF',
    exportData: 'Экспорт данных',
    importData: 'Импорт данных',
    backupCreated: 'Резервная копия создана',
    backupRestored: 'Резервная копия восстановлена',
  },

  // ===========================================================================
  // WINDOWS
  // ===========================================================================
  windows: {
    openStandings: 'Первое окно',
    openCurrentRound: 'Второе окно',
    standingsTitle: 'Турнирная таблица - Прямая трансляция',
    roundTitle: 'Текущий тур - Прямая трансляция',
    projectorMode: 'Режим проектора',
  },

  // ===========================================================================
  // ACTIONS
  // ===========================================================================
  actions: {
    save: 'Сохранить',
    cancel: 'Отмена',
    confirm: 'Подтвердить',
    delete: 'Удалить',
    edit: 'Редактировать',
    add: 'Добавить',
    close: 'Закрыть',
    open: 'Открыть',
    back: 'Назад',
    next: 'Далее',
    finish: 'Завершить',
    reset: 'Сбросить',
    clear: 'Очистить',
    search: 'Поиск',
    filter: 'Фильтр',
    refresh: 'Обновить',
  },

  // ===========================================================================
  // MESSAGES
  // ===========================================================================
  messages: {
    success: 'Успешно',
    error: 'Ошибка',
    warning: 'Внимание',
    info: 'Информация',
    loading: 'Загрузка...',
    saving: 'Сохранение...',
    processing: 'Обработка...',
    saved: 'Сохранено',
    deleted: 'Удалено',
    updated: 'Обновлено',
    created: 'Создано',
  },

  // ===========================================================================
  // VALIDATION
  // ===========================================================================
  validation: {
    required: 'Обязательное поле',
    invalidFormat: 'Неверный формат',
    duplicateEntry: 'Запись уже существует',
    minTeamsRequired: 'Требуется минимум 2 команды',
    deskNumberTaken: 'Номер доски уже занят',
    cannotModifyLocked: 'Невозможно изменить закрытый тур',
    invalidResult: 'Неверный результат',
    tournamentStarted: 'Турнир уже начался',
    minPlayers: 'Каждая команда должна иметь хотя бы одного игрока',
    invalidDeskSet: 'Набор досок должен быть последовательным: 1, 2, 3, ... без пропусков.',
    deskSetMismatch: 'У всех команд должен быть одинаковый набор досок (1..N) без пропусков.',
  },

  // ===========================================================================
  // CONFIRMATIONS
  // ===========================================================================
  confirm: {
    deleteTeam: 'Вы уверены, что хотите удалить команду?',
    deleteTeamWarning: 'Все игроки этой команды будут также удалены.',
    deletePlayer: 'Вы уверены, что хотите удалить игрока?',
    deleteTournament: 'Вы уверены, что хотите удалить турнир?',
    deleteTournamentWarning: 'Все данные турнира будут безвозвратно удалены.',
    unsavedChanges: 'Несохранённые изменения будут потеряны.',
    clearRounds: 'Вы уверены, что хотите очистить все туры?',
    clearRoundsWarning: 'Все результаты будут удалены.',
    regenerateRounds: 'Вы уверены, что хотите пересоздать туры?',
    regenerateRoundsWarning: 'Все текущие результаты будут потеряны.',
  },

  // ===========================================================================
  // PDF REPORTS
  // ===========================================================================
  pdf: {
    tournamentReport: 'ОТЧЁТ О ТУРНИРЕ',
    teamRoundRobin: 'Командный круговой турнир',
    venue: 'Место проведения',
    date: 'Дата',
    arbiter: 'Главный судья',
    organization: 'Организация',
    numberOfTeams: 'Количество команд',
    numberOfRounds: 'Количество туров',
    playSystem: 'Система розыгрыша',
    bergerSystem: 'Круговая (Бергер)',
    reportDate: 'Дата составления отчёта',

    // Sections
    rulesSection: 'Правила и методология',
    teamsSection: 'Участвующие команды',
    roundsSection: 'Результаты по турам',
    teamStandingsSection: 'Командный зачёт',
    individualStandingsSection: 'Личный зачёт',
    deskStandingsSection: 'Зачёт по доскам',
    statisticsSection: 'Статистический анализ',
    signaturesSection: 'Страница подписей',

    // Round sheet
    roundSheet: 'БЛАНК ТУРА',
    signature: 'Подпись', // Added
    resultLegend: 'Обозначения результатов',
    arbiterSignature: 'Подпись судьи',
    notes: 'Примечания',

    // Footer
    generatedBy: 'Создано системой',
    page: 'Страница',
    of: 'из',
  },

  // ===========================================================================
  // STATISTICS
  // ===========================================================================
  stats: {
    title: 'Статистика турнира',
    totalGames: 'Всего партий',
    completedGames: 'Сыграно партий',
    remainingGames: 'Осталось партий',
    whiteWins: 'Победы белых',
    blackWins: 'Победы чёрных',
    draws: 'Ничьи',
    forfeits: 'Технические результаты',
    whiteWinPercentage: 'Процент побед белых',
    blackWinPercentage: 'Процент побед чёрных',
    drawPercentage: 'Процент ничьих',
  },

  // ===========================================================================
  // HELP
  // ===========================================================================
  help: {
    title: 'Справка',
    about: 'О программе',
    howToUse: 'Как пользоваться',
    shortcuts: 'Горячие клавиши',
    contact: 'Контакты',
    version: 'Версия',
  },

  // ===========================================================================
  // COMMON
  // ===========================================================================
  common: {
    tournamentManager: 'Менеджер турниров',
    activeTournamentSession: 'Активная сессия турнира',
    currentlyManaging: 'Вы управляете',
    goToDashboard: 'Перейти к обзору',
    professionalManager: 'Профессиональный менеджер командных круговых турниров',
    viewTournaments: 'Просмотр турниров',
    setupTeamsFirst: 'Сначала настройте команды',
    manage: 'Управление',
    viewTeams: 'Просмотр команд',
    viewRoster: 'Просмотр состава',
    quickStartGuide: 'Краткое руководство',
    recentActivity: 'Недавняя активность',
    noRecentTournaments: 'Нет недавних турниров. Создайте свой первый турнир, чтобы начать!',
    view: 'Просмотр',
    searchTeams: 'Поиск команд...',
    showing: 'Показано',
    of: 'из',
    noMatchesFound: 'Совпадений не найдено',
    checkFilters: 'Проверьте фильтры',
    addTeam: 'Добавить команду',
    shortCode: 'Короткий код (2-5 символов) для отображения команды на табло.',
    warning: 'Внимание',
    cannotUndo: 'Это действие нельзя отменить.',
    deleteTeamConfirm: 'Вы уверены, что хотите удалить эту команду? Все связанные игроки также будут удалены.',
    noTeamsAvailable: 'Нет доступных команд',
    createTeamsFirst: 'Вы должны создать хотя бы одну команду перед добавлением игроков.',
    addFirstPlayer: 'Добавить первого игрока',
    noPlayersRecorded: 'Игроки не зарегистрированы',
    board: 'Доска',
    name: 'Имя',
    action: 'Действие',
    players: 'Игроки',
    addPlayer: 'Добавить игрока',
    assignBoard: 'Назначьте номер доски для этого игрока (1 = Доска 1)',
    deletePlayerConfirm: 'Вы уверены, что хотите удалить этого игрока?',
    manageSessions: 'Управление турнирными сессиями',
    createFirstTournament: 'Создать первый турнир',
    teams: 'КОМАНДЫ',
    mode: 'РЕЖИМ',
    points: 'Очки',
    continueSession: 'Продолжить сессию',
    rankingMode: 'Режим подсчета',
    matchPoints: 'Очки за матчи',
    winDrawLoss: 'Победа=1, Ничья=0.5, Поражение=0',
    gamePoints: 'Очки за партии',
    sumGamePoints: 'Сумма всех очков за партии',
    pairingColorMode: 'Режим цвета фигур',
    alternating: 'Чередующийся',
    alternatingDesc: 'Хозяева: нечетные доски белые, четные доски черные',
    fixed: 'Фиксированный',
    fixedDesc: 'Все хозяева белые, все гости черные',
    noTeamsAvailableCreate: 'Нет доступных команд. Сначала создайте команды.',
    deleteWarning: 'Это действие нельзя отменить.',
    deleteTournamentConfirm: 'Вы уверены, что хотите удалить этот турнир? Все связанные данные будут безвозвратно удалены.',
    noActiveTournament: 'Нет активного турнира',
    selectTournamentFirst: 'Пожалуйста, выберите или создайте турнир для продолжения.',
    chiefArbiter: 'Главный арбитр',
    progress: 'Прогресс',
    managePairings: 'Управление жеребьевкой и результатами',
    currentRankings: 'Текущие рейтинги и статистика',
    pdfDataExport: 'Экспорт PDF и данных',
    readyForPrint: 'Готово к печати',
    quickSettings: 'Быстрые настройки',
    overview: 'Обзор',
    noRoundsGenerated: 'Туры не сгенерированы',
    generateRoundsFirst: 'Управление жеребьевкой и результатами',
    generate: 'Сгенерировать',
    clearAll: 'Очистить все',
    generateRounds: 'Сгенерировать туры',
    broadcastRound: 'Транслировать тур',
    live: 'В эфире',
    unlock: 'Разблокировать',
    lock: 'Заблокировать',
    bye: 'БАЙ',
    tournamentRankings: 'Турнирные рейтинги',
    teamsTab: 'Команды',
    playersTab: 'Игроки',
    desksTab: 'Доски',
    noStandingsData: 'Нет данных таблицы. Сначала завершите несколько туров.',
    noStandingsDataShort: 'Нет данных таблицы.',
    desk: 'Доска',
    generateRoundsWarning: 'Сначала сгенерируйте туры для создания отчетов',
    today: 'Сегодня',
    deskNumberTaken: 'Номер доски уже занят',
  },

  // ===========================================================================
  // ERRORS
  // ===========================================================================
  errors: {
    loadFailed: 'Не удалось загрузить данные',
    saveFailed: 'Не удалось сохранить данные',
    exportFailed: 'Не удалось экспортировать данные',
    importFailed: 'Не удалось импортировать данные',
    invalidFile: 'Неверный формат файла',
    networkError: 'Ошибка сети',
    unknownError: 'Неизвестная ошибка',
  },

  rounds: {
    // Format titles
    roundRobinTitle: 'Круговая система',
    swissTitle: 'Швейцарская система',
    knockoutTitle: 'Олимпийская система',
    customTitle: 'Ручная жеребьёвка',
    // Subtitles
    roundRobinSubtitle: 'Каждая команда играет со всеми',
    swissSubtitle: 'Жеребьёвка по очкам каждый тур',
    knockoutSubtitleSingle: 'Одиночная элиминация',
    knockoutSubtitleDouble: 'Двойная элиминация',
    customSubtitle: 'Ручные пары — определите свою схему',
    eliminated: 'выбыло',
    // Buttons
    generateRounds: 'Сгенерировать туры',
    generateBracket: 'Сгенерировать сетку',
    generateNextRound: 'Сгенерировать следующий тур',
    clearAll: 'Очистить все',
    clearBracket: 'Очистить сетку',
    clearRounds: 'Очистить туры',
    // Empty states
    noRoundsTitle: 'Туры не сгенерированы',
    noRoundsDesc: 'Нажмите «Сгенерировать туры» для создания расписания.',
    noBracketTitle: 'Сетка не создана',
    noBracketDesc: 'Нажмите «Сгенерировать сетку» для создания сетки.',
    noSwissTitle: 'Нет швейцарских туров',
    noSwissDesc: 'Нажмите «Сгенерировать следующий тур» для первой жеребьёвки.',
    noCustomTitle: 'Туры не созданы',
    noCustomDesc: 'Туры ещё не созданы. Нажмите «Сгенерировать».',
    // Round selector
    roundLabel: 'Тур',
    roundDetail: 'Детали',
    matches: 'матчей',
    live: 'Эфир',
    // Lock/Unlock
    lock: 'Закрыть',
    unlock: 'Открыть',
    // Bracket
    winnersBracket: 'Сетка победителей',
    bracket: 'Сетка',
    losersBracket: 'Сетка проигравших',
    grandFinal: 'Гранд-финал',
    bracketReset: 'Перезагрузка сетки',
    final: 'Финал',
    semiFinal: 'Полуфинал',
    quarterFinal: 'Четвертьфинал',
    tbd: 'Ожидание',
    bye: 'БАЙ',
    // Swiss
    swissStandings: 'Таблица',
    swissTeam: 'Команда',
    swissPts: 'Очки',
    swissBh: 'Бух',
    swissComplete: 'завершено',
    swissPairingWarnings: 'Предупреждения жеребьёвки',
    swissMaxRoundsReached: 'Достигнуто максимум туров',
    swissAllRoundsComplete: 'Все туры швейцарского турнира завершены.',
    // Custom info
    customInfo: 'Пары определены вашей конфигурацией. Результаты можно вносить в любой тур.',
    // Round completion
    roundComplete: 'завершено',
    teamsWillBe: 'команд будут распределены в сетку.',
  },

  settings: {
    title: 'Настройки',
    theme: 'Тема',
    light: 'Светлая',
    dark: 'Тёмная',
    language: 'Язык',
  },

  auth: {
    login: 'Войти',
    register: 'Регистрация',
    logout: 'Выйти',
    email: 'Электронная почта',
    password: 'Пароль',
    name: 'Полное имя',
    confirmPassword: 'Подтвердите пароль',
    loginTitle: 'Вход в Curius',
    registerTitle: 'Создать аккаунт Curius',
    noAccount: 'Нет аккаунта?',
    haveAccount: 'Уже есть аккаунт?',
    invalidCredentials: 'Неверный email или пароль',
    passwordsDoNotMatch: 'Пароли не совпадают',
    registerSuccess: 'Аккаунт успешно создан!',
    adminSeedNotice: 'Система инициализирована. Вы можете войти с учетными данными администратора по умолчанию.',
  },

  admin: {
    dashboard: 'Панель администратора',
    users: 'Управление пользователями',
    settings: 'Настройки сайта',
    totalUsers: 'Всего пользователей',
    totalTournaments: 'Всего турниров',
    totalTeams: 'Всего команд',
    totalPlayers: 'Всего игроков',
    role: 'Роль',
    dateJoined: 'Дата регистрации',
    actions: 'Действия',
    deleteUser: 'Удалить пользователя',
    deleteConfirm: 'Вы уверены, что хотите удалить этого пользователя? Это действие необратимо.',
    cannotDeleteSelf: 'Вы не можете удалить собственный аккаунт администратора.',
    systemStats: 'Системная статистика',
    registeredUsers: 'Зарегистрированные пользователи',
  },
} as const

export const ru = mergeLocaleTrees(mergeLocaleTrees(baseRu, RU_PARITY_PATCH), V31_RU_PATCH)

// Type for the localization object
export type Localization = typeof ru

// Helper function to get a translation
export function t(key: string): string {
  const keys = key.split('.')
  let value: unknown = ru

  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = (value as Record<string, unknown>)[k]
    } else {
      console.warn(`Translation not found: ${key}`)
      return key
    }
  }

  return typeof value === 'string' ? value : key
}
