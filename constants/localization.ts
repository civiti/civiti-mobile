export const Localization = {
  // Tab labels
  tabs: {
    issues: 'Probleme',
    create: 'Creează',
    myIssues: 'Ale mele',
    profile: 'Profil',
  },

  // Urgency levels
  urgency: {
    Low: 'Scăzută',
    Medium: 'Medie',
    High: 'Ridicată',
    Urgent: 'Urgentă',
  },

  // Issue statuses (internal/full)
  status: {
    Draft: 'Ciornă',
    Submitted: 'Trimisă',
    UnderReview: 'În Evaluare',
    Active: 'Activă',
    Resolved: 'Rezolvată',
    Rejected: 'Respinsă',
    Cancelled: 'Anulată',
  },

  // User-facing simplified statuses
  statusSimple: {
    Active: 'Activ',
    Resolved: 'Rezolvat',
    Rejected: 'Respins',
  },

  // Issue categories
  category: {
    Infrastructure: 'Infrastructură',
    Environment: 'Mediu',
    Transportation: 'Transport',
    PublicServices: 'Servicii Publice',
    Safety: 'Siguranță',
    Other: 'Altele',
  },

  // Issue card meta
  issues: {
    votes: 'voturi',
    emails: 'emailuri trimise',
  },

  // Relative time
  timeAgo: {
    now: 'acum',
    minutes: 'min',
    hours: 'h',
    days: 'z',
    weeks: 'săpt',
    months: 'luni',
  },

  // Error messages
  errors: {
    noConnection: 'Fără conexiune la internet',
    noPermission: 'Nu ai permisiunea necesară',
    notFound: 'Nu a fost găsit',
    tooManyRequests: 'Prea multe cereri. Încearcă mai târziu.',
    generic: 'A apărut o eroare. Încearcă din nou.',
    signInAgain: 'Sesiunea a expirat. Conectează-te din nou.',
    // By the server's `code`
    codes: {
      ISSUE_NOT_EDITABLE: 'Problema nu mai poate fi editată.',
      ISSUE_EDIT_CONFLICT: 'Problema s-a schimbat de când ai deschis-o.',
      ISSUE_STATUS_CONFLICT: 'Starea problemei s-a schimbat între timp. Reîncarcă pagina.',
    } as Record<string, string | undefined>,
    // By the server's text, for the errors that have no code
    reasons: {
      'Content violates community guidelines':
        'Textul încalcă regulile comunității. Reformulează-l și încearcă din nou.',
      'You cannot vote on your own issue': 'Nu poți vota propria problemă.',
      'You have already voted on this issue': 'Ai votat deja această problemă.',
      'You have not voted on this issue': 'Votul a fost deja retras.',
      'Can only vote on active issues': 'Poți vota doar problemele active.',
      'Issue is not active': 'Problema nu mai este activă.',
      'Issue is no longer active': 'Problema nu mai este activă.',
      'Cannot comment on non-active issues': 'Poți comenta doar la problemele active.',
      'You cannot vote on your own comment': 'Nu poți vota propriul comentariu.',
      'You have already voted on this comment': 'Ai votat deja acest comentariu.',
      'You have not voted on this comment': 'Votul a fost deja retras.',
      'Please wait before posting another comment':
        'Așteaptă puțin înainte de a scrie alt comentariu.',
      'You have already posted this comment': 'Ai scris deja acest comentariu.',
      'You cannot block yourself': 'Nu te poți bloca pe tine.',
      'Duplicate custom authority emails are not allowed':
        'Două autorități au aceeași adresă de email. Păstrează doar una.',
      'This account has been deleted': 'Acest cont a fost șters.',
    } as Record<string, string | undefined>,
    // By the name of the field the server refused, in lower case
    fields: {
      title: 'Titlul trebuie să aibă între 1 și 200 de caractere.',
      description: 'Descrierea trebuie să aibă între 10 și 2000 de caractere.',
      address: 'Verifică adresa.',
      district: 'Lipsește sectorul. Alege din nou locația pe hartă.',
      authorities: 'Poți alege cel mult 5 autorități.',
      photourls: 'Ai adăugat prea multe fotografii.',
      desiredoutcome: 'Rezultatul dorit poate avea cel mult 1000 de caractere.',
      communityimpact: 'Impactul asupra comunității poate avea cel mult 1000 de caractere.',
    } as Record<string, string | undefined>,
  },

  // CTAs
  actions: {
    retry: 'Reîncearcă',
    cancel: 'Anulează',
    close: 'Închide',
    closeSheetHint: 'Revii la ecranul de dinainte',
    delete: 'Șterge',
    edit: 'Editează',
    back: 'Înapoi',
  },

  // State messages
  states: {
    loading: 'Se încarcă...',
    emptyIssues: 'Nu există probleme încă',
    emptyComments: 'Fii primul care comentează',
  },

  // Filter sheet
  filter: {
    title: 'Filtrează',
    apply: 'Aplică filtrele',
    reset: 'Resetează',
    categoryLabel: 'Categorie',
    urgencyLabel: 'Urgență',
    statusLabel: 'Status',
    sortLabel: 'Sortare',
    activeFilters: 'filtre active',
  },

  // View toggle
  viewToggle: {
    list: 'Listă',
    map: 'Hartă',
  },

  // Map
  map: {
    noPins: 'Nu sunt probleme de afișat pe hartă',
    webUnavailable: 'Harta nu este disponibilă pe web',
  },

  // Sort options
  sort: {
    newest: 'Cele mai noi',
    oldest: 'Cele mai vechi',
    mostSupported: 'Cele mai susținute',
    mostUrgent: 'Cele mai urgente',
  },

  // Issue detail
  detail: {
    description: 'Descriere',
    desiredOutcome: 'Rezultat dorit',
    communityImpact: 'Impact asupra comunității',
    authorities: 'Autorități responsabile',
    location: 'Locație',
    submittedBy: 'Trimisă de',
    emailsSent: 'Emailuri trimise',
    votes: 'Voturi',
    authoritiesCount: 'Autorități',
    share: 'Distribuie',
    openInMaps: 'Deschide în hărți',
    photoAlt: 'Fotografia problemei',
    vote: 'Votează',
    voteRemove: 'Retrage votul',
    voteCount: 'voturi',
  },

  // Comments
  comments: {
    title: 'Comentarii',
    publicNote:
      'Comentariul apare public, cu numele tău. Textul este verificat automat de OpenAI, o companie din SUA.',
    deleted: '[Comentariu șters]',
    hidden: '[Comentariu ascuns]',
    showReplies: (count: number) => {
      const noun =
        count === 1
          ? 'răspuns'
          : count % 100 === 0 || count >= 20
            ? 'de răspunsuri'
            : 'răspunsuri';
      return `Arată ${count} ${noun}`;
    },
    hideReplies: 'Ascunde răspunsurile',
    loadMore: 'Încarcă mai multe',
    sortNewest: 'Cele mai noi',
    sortMostHelpful: 'Cele mai utile',
    level: 'Niv.',
    placeholder: 'Scrie un comentariu...',
    send: 'Trimite',
    replyingTo: (name: string) => `Răspunzi la ${name}`,
    replyIndicator: (name: string) => `Răspuns la ${name}`,
    helpful: 'Util',
    replyAction: 'Răspunde',
    edited: '(editat)',
    deleteConfirmTitle: 'Șterge comentariul',
    deleteConfirmMessage: 'Ești sigur că vrei să ștergi acest comentariu?',
    deleteConfirmYes: 'Da, șterge',
    editSave: 'Salvează',
    editCancel: 'Anulează',
    repliesUnavailable: 'Răspunsurile nu sunt disponibile momentan',
    repliesMayLoadWithMore: 'Răspunsurile pot apărea la încărcare suplimentară',
  },

  // Activity feed
  activity: {
    title: 'Activitate recentă',
    empty: 'Nicio activitate recentă',
  },

  // Onboarding
  onboarding: {
    slide1Title: 'Descoperă problemele din comunitatea ta',
    slide1Subtitle: 'Explorează problemele raportate în zona ta și rămâi informat.',
    slide2Title: 'Trimite emailuri autorităților',
    slide2Subtitle: 'Participă la campanii coordonate de email către instituții.',
    slide3Title: 'Fă diferența împreună',
    slide3Subtitle: 'Votează, comentează și urmărește progresul problemelor.',
    start: 'Începe',
    skip: 'Sari peste',
  },

  // Email campaign
  email: {
    promptTitle: 'Ai trimis emailul?',
    promptYes: 'Da, am trimis',
    promptNo: 'Nu',
    sentSuccess: 'Mulțumim! Emailul a fost numărat.',
    sentNotCounted: 'Mulțumim! Pentru aceeași problemă numărăm cel mult un email pe oră.',
    openFailed: 'Nu s-a putut deschide aplicația de email',
    sendFailed: 'Emailul nu a putut fi trimis. Încearcă din nou.',
    photosFailed: 'Fotografiile nu au putut fi pregătite pentru email. Încearcă din nou.',
    photosMissing: (ready: number, wanted: number) =>
      `${
        ready === 1
          ? `Doar o fotografie din ${wanted} a putut fi pregătită.`
          : `Doar ${ready} din ${wanted} fotografii au putut fi pregătite.`
      } Poți trimite emailul așa sau poți încerca din nou mai târziu.`,
    sendWithFewerPhotos: 'Trimite așa',
    preparingPhotos: 'Se pregătesc fotografiile...',
    onlyActive: 'Poți trimite emailul doar pentru o problemă activă, pe care o poate vedea oricine.',
    chooseApp: 'Alege aplicația de email',
    chooseAppPhotosNote: (count: number) =>
      count === 1
        ? 'Doar aplicația Mail primește fotografia automat. În oricare alta o atașezi tu, din galerie.'
        : 'Doar aplicația Mail primește fotografiile automat. În oricare alta le atașezi tu, din galerie.',
    mailWithPhotos: (count: number) =>
      count === 1 ? 'Mail (cu fotografia atașată)' : 'Mail (cu fotografiile atașate)',
    defaultApp: 'Aplicația de email implicită',
    instructionsTitle: 'Instrucțiuni importante',
    instructionsBody:
      'Emailul conține câmpuri marcate cu [ ] pe care trebuie să le completezi cu datele tale personale înainte de trimitere.',
    instructionsPlaceholders: [
      '[NUMELE TĂU COMPLET] → numele tău legal complet',
      '[ADRESA TA DE DOMICILIU] → adresa completă',
      '[NUMĂRUL TĂU DE TELEFON] → telefonul tău',
    ] as readonly string[],
    instructionsNote:
      'Conform O.G. 27/2002, petiția trebuie să conțină numele și adresa ta pentru a fi luată în considerare.',
    instructionsContinue: 'Am înțeles, deschide emailul',
    // Where the mail app takes no files from Civiti, the person attaches the photos by hand.
    manualPhotos: (count: number) =>
      count === 1
        ? 'Aplicația ta de email nu poate primi fotografia direct din Civiti. Salveaz-o în galerie, apoi atașeaz-o la email înainte să-l trimiți.'
        : 'Aplicația ta de email nu poate primi fotografiile direct din Civiti. Salvează-le în galerie, apoi atașează-le la email înainte să-l trimiți.',
    savePhotos: (count: number) =>
      count === 1 ? 'Salvează fotografia în galerie' : `Salvează cele ${count} fotografii în galerie`,
    photosInGallery: (count: number) =>
      count === 1 ? 'Fotografia este în galeria ta.' : `Cele ${count} fotografii sunt în galeria ta.`,
    photosPartlyInGallery: (saved: number, count: number) =>
      saved === 1
        ? `Doar o fotografie din ${count} este în galeria ta.`
        : `Doar ${saved} din ${count} fotografii sunt în galeria ta.`,
    saveAgain: 'Salvează din nou',
    saveFailed: (count: number) =>
      count === 1
        ? 'Fotografia nu a putut fi salvată. Încearcă din nou.'
        : 'Fotografiile nu au putut fi salvate. Încearcă din nou.',
    savePermissionDenied:
      'Civiti nu are voie să adauge fotografii în galerie. Poți permite asta din Setări.',
    // Petition template (O.G. 27/2002), the same as on the website except for the photos:
    // the website asks people to attach them, the app attaches them where the phone allows it.
    petition: {
      subjectTemplate: (title: string) =>
        `Petiție - [NUMELE TĂU COMPLET] - ${title}`,
      salutation: (authorityName: string) => `Către: ${authorityName}`,
      petitionerLine:
        'Subsemnatul/a [NUMELE TĂU COMPLET], cu domiciliul în [ADRESA TA DE DOMICILIU], vă adresez următoarea petiție:',
      issueLabel: 'Problemă:',
      locationLabel: 'Locație:',
      locationFallback: 'Locație nespecificată',
      authorityFallback: 'Autoritate',
      defaultDesiredOutcome:
        'Vă solicit să luați măsurile necesare pentru remedierea acestei probleme în cel mai scurt timp posibil.',
      /** The name the authority sees. Its ending tells the mail app that it is a JPEG. */
      photoFileName: (position: number) => `fotografie-${position}.jpg`,
      photosAttached: (count: number) =>
        count === 1
          ? 'Atașez o fotografie care documentează problema.'
          : `Atașez ${count} fotografii care documentează problema.`,
      legalParagraph:
        'Conform O.G. 27/2002, vă rog să îmi comunicați numărul de înregistrare al petiției și răspunsul în termenul legal de 30 de zile.',
      signature: 'Cu stimă,\n[NUMELE TĂU COMPLET]\nTelefon: [NUMĂRUL TĂU DE TELEFON]',
    },
  },

  // Authority
  authority: {
    sendEmail: 'Trimite email',
    noEmail: 'Email indisponibil',
    defaultName: 'Autoritate',
  },

  // Auth
  auth: {
    header: 'Conectează-te pentru a continua',
    googleSignIn: 'Continuă cu Google',
    appleSignIn: 'Continuă cu Apple',
    termsNotice: 'Dacă te conectezi cu Google sau Apple, accepți termenii și condițiile.',
    emailLabel: 'Email',
    passwordLabel: 'Parolă',
    submitButton: 'Autentificare',
    noAccount: 'Nu ai cont?',
    register: 'Înregistrează-te',
    forgotPassword: 'Ai uitat parola?',
    orDivider: 'sau',
    errors: {
      invalidCredentials: 'Email sau parolă incorectă',
      emailNotConfirmed: 'Confirmă întâi adresa de email, din linkul pe care ți l-am trimis.',
      oauthFailed: 'Autentificarea a eșuat. Încearcă din nou.',
      emailRequired: 'Emailul este obligatoriu',
      passwordRequired: 'Parola este obligatorie',
      invalidEmail: 'Adresa de email nu este validă',
    },
    forgotPasswordTitle: 'Resetare parolă',
    forgotPasswordDescription:
      'Introdu adresa de email și îți vom trimite un link de resetare.',
    forgotPasswordSubmit: 'Trimite linkul',
    forgotPasswordAlreadySent:
      'Am trimis deja un link la această adresă. Caută-l în email sau încearcă din nou peste un minut.',
    forgotPasswordSuccess:
      'Verifică-ți emailul! Am trimis un link de resetare a parolei. Deschide-l pe acest telefon.',
  },

  // Registration flow
  register: {
    header: 'Creează un cont',
    displayNameLabel: 'Nume afișat',
    termsCheckboxLabel: 'Acceptă termenii',
    termsAcceptPrefix: 'Accept',
    termsLinkText: 'termenii și condițiile',
    submitButton: 'Creează contul',
    hasAccount: 'Ai deja cont?',
    login: 'Conectează-te',
    profileHeader: 'Completează profilul',
    countyLabel: 'Județ',
    cityLabel: 'Oraș',
    districtLabel: 'Sector',
    residenceLabel: 'Tip locuință',
    residenceApartment: 'Apartament',
    residenceHouse: 'Casă',
    residenceBusiness: 'Business',
    notificationsHeader: 'Emailuri de la Civiti',
    notifyIssueUpdates: 'Actualizări probleme',
    notifyCommunityNews: 'Știri comunitate',
    notifyMonthlyDigest: 'Rezumat lunar',
    notifyAchievements: 'Realizări',
    finishButton: 'Finalizează',
    skipButton: 'Completează mai târziu',
    defaultCounty: 'București',
    defaultCity: 'București',
    districts: [
      'Sector 1',
      'Sector 2',
      'Sector 3',
      'Sector 4',
      'Sector 5',
      'Sector 6',
    ] as readonly string[],
    termsPromptTitle: 'Termeni și condiții',
    termsPromptBody: 'Pentru a continua, trebuie să accepți termenii și condițiile.',
    termsPromptAccept: 'Accept',
    termsPromptDecline: 'Renunță',
    emailConfirmationSent:
      'Verifică-ți emailul! Am trimis un link de confirmare a contului.',
    errors: {
      displayNameRequired: 'Numele afișat este obligatoriu',
      termsRequired: 'Trebuie să accepți termenii și condițiile',
      passwordTooShort: 'Parola trebuie să aibă cel puțin 6 caractere',
      signUpFailed: 'Înregistrarea a eșuat. Încearcă din nou.',
      emailAlreadyRegistered:
        'Acest email este deja înregistrat. Încearcă să te autentifici.',
      profileFailed: 'Salvarea profilului a eșuat. Încearcă din nou.',
    },
  },

  // Reset password
  resetPassword: {
    header: 'Setează o parolă nouă',
    newPasswordLabel: 'Parolă nouă',
    confirmPasswordLabel: 'Confirmă parola',
    submitButton: 'Schimbă parola',
    success: 'Parola a fost schimbată cu succes!',
    continue: 'Continuă',
    invalidLink:
      'Linkul a expirat, a fost deja folosit sau a fost cerut de pe alt telefon.',
    requestNewLink: 'Cere un link nou',
    errors: {
      passwordTooShort: 'Parola trebuie să aibă cel puțin 6 caractere',
      passwordsMismatch: 'Parolele nu se potrivesc',
      updateFailed: 'Schimbarea parolei a eșuat. Încearcă din nou.',
      samePassword: 'Alege o parolă diferită de cea veche.',
      sessionExpired: 'Sesiunea a expirat. Solicită un nou link de resetare.',
    },
  },

  // A new issue: camera, place, details
  newIssue: {
    // Camera
    cameraTitle: 'Fotografiază problema',
    cameraHint: 'Fă 2-4 fotografii: una de ansamblu și una de aproape.',
    takePhoto: 'Fă o fotografie',
    gallery: 'Galerie',
    torchOn: 'Pornește lanterna',
    torchOff: 'Oprește lanterna',
    done: 'Gata',
    photo: (n: number) => `Fotografia ${n}`,
    deletePhoto: (n: number) => `Șterge fotografia ${n}`,
    photoCount: (count: number, max: number) => `${count} din ${max} fotografii`,
    photoLimit: (max: number) => `Poți adăuga cel mult ${max} fotografii.`,
    photoFailed: 'Fotografia nu a putut fi salvată. Încearcă din nou.',
    cameraWindowed: 'Camera merge doar pe tot ecranul. Mărește fereastra sau alege din galerie.',
    cameraDenied:
      'Civiti nu are acces la cameră. Îl poți permite din Setări sau poți alege fotografii din galerie.',
    cameraFailed: 'Camera nu a pornit. Poți alege fotografii din galerie.',
    openSettings: 'Deschide Setări',
    draftFound: 'Ai o sesizare începută.',
    startOver: 'Începe alta',
    startOverTitle: 'Începi altă sesizare?',
    startOverMessage: 'Fotografiile și textul de până acum se șterg.',
    closeTitle: 'Păstrezi sesizarea începută?',
    closeMessage: 'Dacă o păstrezi, o găsești aici data viitoare.',
    keepDraft: 'Păstrează',
    deleteDraft: 'Șterge',

    // Place
    placeTitle: 'Unde este problema?',
    searchPlaceholder: 'Caută o stradă sau un loc',
    clearSearch: 'Șterge textul',
    moveMap: 'Mută harta până când pinul ajunge la locul problemei.',
    findingAddress: 'Se caută adresa...',
    useMyLocation: 'Folosește locația mea',
    locationDenied: 'Civiti nu are acces la locație. Caută adresa sau permite accesul din Setări.',
    locationOff: 'Locația telefonului este oprită. Pornește-o sau caută adresa.',
    locationFailed: 'Nu am putut afla unde ești. Caută adresa sau mută harta.',
    outsideArea:
      'Civiti funcționează deocamdată doar în București. Mută harta sau caută o adresă din oraș.',
    nearBorder: 'Locul este la limita dintre sectoare. Verifică sectorul.',
    noResults: 'Nicio adresă găsită. Încearcă doar numele străzii.',
    searchFailed: 'Căutarea nu a mers. Verifică conexiunea la internet.',
    useTypedAddress: (address: string) => `Folosește „${address}”`,
    addressAtPin: (address: string) => `La pin: ${address}`,
    useAddressAtPin: 'Folosește adresa de la pin',
    unknownAddress: 'Nu știm adresa acestui loc. Apasă aici și scrie-o.',
    addressFailed: 'Adresa nu a putut fi găsită. Verifică conexiunea la internet.',
    chooseDistrict: 'Sau alege tu sectorul.',
    confirmPlace: 'Confirmă locul',

    // Details
    detailsTitle: 'Verifică și trimite',
    autofilling: 'Completăm din fotografii...',
    writeMyself: 'Scriu eu',
    autofilled: 'Completat de AI din fotografiile tale. Verifică și modifică ce vrei.',
    autofilledWithDetails:
      'Completat de AI din fotografiile tale, inclusiv la „Mai multe detalii”. Verifică și modifică ce vrei.',
    autofill: 'Completează din fotografii',
    autofillFailed: 'Nu am putut completa automat. Scrie tu câteva cuvinte.',
    autofillAgainFailed: 'Noua încercare nu a reușit.',
    autofillLimit: 'Ai folosit completarea automată de prea multe ori. Poți scrie tu mai departe.',
    checkField: 'Verifică',
    notCivic:
      'Fotografiile nu par să arate o problemă din spațiul public. Dacă ne înșelăm, scrie tu despre ce este vorba.',
    // The start of the next three. Without numbers, it is not known which photos.
    inPhotos: (numbers: number[]) => {
      if (numbers.length === 0) return 'În fotografii';
      if (numbers.length === 1) return `În fotografia ${numbers[0]}`;
      return `În fotografiile ${numbers.slice(0, -1).join(', ')} și ${numbers.at(-1)}`;
    },
    facesVisible: (inPhotos: string) =>
      `${inPhotos} par să fie persoane care pot fi recunoscute. Fotografiile vor fi publice.`,
    platesVisible: (inPhotos: string) =>
      `${inPhotos} se văd numere de înmatriculare. Fotografiile vor fi publice.`,
    facesAndPlatesVisible: (inPhotos: string) =>
      `${inPhotos} par să fie persoane și numere de înmatriculare care pot fi recunoscute. Fotografiile vor fi publice.`,
    photosLabel: 'Fotografii',
    changePhotos: 'Modifică fotografiile',
    categoryLabel: 'Categorie',
    titleLabel: 'Titlu',
    titlePlaceholder: 'De exemplu: Groapă în fața școlii',
    descriptionLabel: 'Descriere',
    descriptionPlaceholder: 'Spune pe scurt ce se întâmplă',
    enhance: 'Îmbunătățește cu AI',
    enhancing: 'Se îmbunătățește...',
    enhanced: 'Text îmbunătățit de AI. Verifică și modifică ce vrei.',
    enhancedWithDetails:
      'Text îmbunătățit de AI, inclusiv la „Mai multe detalii”. Verifică și modifică ce vrei.',
    undoEnhance: 'Revino la textul dinainte',
    enhanceUndone: 'Textul dinainte este înapoi.',
    enhanceFailed: 'Îmbunătățirea a eșuat. Încearcă din nou.',
    enhanceUnchanged: 'Textul e deja clar, AI nu a schimbat nimic.',
    enhanceInterrupted: 'Ai modificat textul, așa că l-am lăsat cum e. Apasă din nou când ai terminat.',
    placeLabel: 'Loc',
    changePlace: 'Schimbă locul',
    authoritiesLabel: 'Autorități responsabile',
    changeAuthorities: 'Schimbă autoritățile',
    noAuthorities: 'Nicio autoritate aleasă',
    authoritiesFailed: 'Nu am putut încărca autoritățile.',
    publicNote:
      'După aprobare, sesizarea apare public, cu numele tău, fotografiile și locul exact. Administratorul o poate citi și cu asistentul AI Claude, de la Anthropic, care primește numele tău, fotografiile și locul. Textele sunt verificate automat de OpenAI, o companie din SUA.',
    moreDetails: 'Mai multe detalii',
    urgencyLabel: 'Urgență',
    desiredOutcomeLabel: 'Ce ar trebui făcut',
    desiredOutcomePlaceholder: 'De exemplu: repararea trotuarului',
    communityImpactLabel: 'Pe cine afectează',
    communityImpactPlaceholder: 'De exemplu: copiii care merg la școală',
    optional: 'opțional',
    charCount: (n: number, max: number) => `${n}/${max}`,

    // Authorities
    authoritiesTitle: 'Cine ar trebui să rezolve?',
    authoritiesSubtitle: (max: number) => `Alege cel mult ${max} autorități.`,
    suggestedAuthorities: 'Potrivite pentru această problemă',
    otherAuthorities: 'Alte autorități',
    addAuthority: 'Adaugă altă autoritate',
    authorityName: 'Numele autorității',
    authorityEmail: 'Emailul autorității',
    add: 'Adaugă',
    authorityNameRequired: 'Scrie numele autorității.',
    authorityEmailInvalid: 'Adresa de email nu este validă.',
    authorityAlreadyChosen: 'O autoritate cu această adresă de email este deja aleasă.',
    duplicateAuthorities: 'Două autorități au aceeași adresă de email. Șterge una dintre ele.',
    maxAuthorities: (max: number) => `Poți alege cel mult ${max} autorități.`,

    // Sending
    send: 'Trimite',
    uploadingPhotos: 'Se încarcă fotografiile...',
    sendAfterUpload:
      'Rămâi pe acest ecran. Trimitem problema imediat ce se încarcă fotografiile.',
    uploadFailed: 'Unele fotografii nu s-au încărcat.',
    retryPhoto: (n: number) => `Încarcă din nou fotografia ${n}`,
    missingPhoto: 'Adaugă cel puțin o fotografie.',
    missingPlace: 'Alege locul problemei.',
    missingCategory: 'Alege categoria.',
    missingTitle: 'Scrie un titlu.',
    shortDescription: (min: number) => `Descrie problema în cel puțin ${min} caractere.`,
    missingAuthority: 'Alege cel puțin o autoritate.',
    sendFailed: 'Trimiterea a eșuat. Încearcă din nou.',
    // The connection dropped or the server had a problem, so it may have arrived all the same.
    sendUnsure:
      'Nu știm dacă problema a ajuns la noi. Verifică în „Ale mele” înainte să o trimiți din nou.',

    // Sent
    sentTitle: 'Problema a fost trimisă la verificare!',
    sentMessage:
      'Un administrator o verifică înainte să apară public. Te anunțăm când apare, ca să poți trimite emailul către autorități.',
    viewMyIssues: 'Vezi problemele mele',
  },

  // My Issues
  myIssues: {
    title: 'Ale mele',
    filterAll: 'Toate',
    filterActive: 'Active',
    filterResolved: 'Rezolvate',
    filterRejected: 'Respinse',
    emptyTitle: 'Nu ai creat încă nicio problemă',
    emptyAction: 'Creează o problemă',
    editTitle: 'Editează problema',
    saveChanges: 'Salvează modificările',
    reviewNotice: 'După salvare, un administrator va verifica problema.',
    reviewNoticeActive:
      'După salvare, problema nu mai apare public până când un administrator aprobă modificările. Voturile se păstrează.',
    saveActiveTitle: 'Salvezi modificările?',
    save: 'Salvează',
    conflictMessage:
      'Problema s-a schimbat de când ai deschis-o. Reîncarcă pentru a vedea versiunea de acum. Ce ai scris aici și nu a fost salvat se pierde.',
    reload: 'Reîncarcă',
    saving: 'Se salvează...',
    saveSuccess: 'Modificările au fost salvate',
    saveError: 'Eroare la salvare',
    addPhotos: 'Adaugă fotografii',
    camera: 'Cameră',
    permissionDenied: 'Accesul a fost refuzat. Verifică setările aplicației.',
    uploading: 'Se încarcă...',
    uploadFailed: 'Încărcarea a eșuat. Încearcă din nou.',
  },

  // Profile
  profile: {
    levelBadge: (n: number) => `Nivel ${n}`,
    points: (n: number) => `${n} puncte`,
    levelProgress: 'Progres nivel',
    pointsToNext: (n: number) => `${n} puncte până la nivelul următor`,
    statsTitle: 'Statistici',
    issuesReported: 'Probleme raportate',
    issuesResolved: 'Probleme rezolvate',
    communityVotes: 'Voturi comunitate',
    loginStreak: 'Serie autentificări',
    badgesTitle: 'Insigne recente',
    badgesViewAll: 'Vezi toate',
    badgesEmpty: 'Nu ai obținut încă nicio insignă',
    achievementsTitle: 'Realizări active',
    achievementsViewAll: 'Vezi toate',
    achievementsEmpty: 'Nu ai realizări active momentan',
    editProfile: 'Editează profilul',
    leaderboard: 'Clasament',
    settings: 'Setări',
    logout: 'Deconectare',
    logoutConfirmTitle: 'Deconectare',
    logoutConfirmMessage: 'Ești sigur că vrei să te deconectezi?',
    logoutConfirmYes: 'Da, deconectează-mă',
    loginRequired: 'Conectează-te pentru a vedea profilul',
    gamificationUnavailable: 'Statisticile nu sunt disponibile momentan',
  },

  // Badges screen
  badges: {
    title: 'Insigne',
    earnedSection: 'Obținute',
    lockedSection: 'Blocate',
    empty: 'Nu ai obținut încă nicio insignă',
  },

  // Achievements screen
  achievements: {
    title: 'Realizări',
    inProgress: 'În progres',
    completed: 'Completate',
    rewardPoints: (n: number) => `+${n} puncte`,
    emptyInProgress: 'Nu ai realizări în progres',
    emptyCompleted: 'Nu ai realizări completate',
  },

  // Leaderboard screen
  leaderboard: {
    title: 'Clasament',
    periodAllTime: 'Tot timpul',
    periodMonthly: 'Lunar',
    periodWeekly: 'Săptămânal',
    categoryPoints: 'Puncte',
    categoryIssues: 'Probleme',
    categoryResolved: 'Rezolvate',
    empty: 'Clasamentul nu este disponibil momentan',
    points: (n: number) => `${n} pt`,
    level: (n: number) => `Niv. ${n}`,
  },

  // Edit profile screen
  editProfile: {
    title: 'Editează profilul',
    displayNameLabel: 'Nume afișat',
    displayNameNote:
      'Numele apare public și este verificat automat de OpenAI, o companie din SUA.',
    countyLabel: 'Județ',
    cityLabel: 'Oraș',
    districtLabel: 'Sector',
    residenceLabel: 'Tip locuință',
    saveButton: 'Salvează modificările',
    saving: 'Se salvează...',
    saveSuccess: 'Profilul a fost actualizat',
    saveFailed: 'Actualizarea profilului a eșuat. Încearcă din nou.',
    displayNameRequired: 'Numele afișat este obligatoriu',
  },

  // Settings screen
  settings: {
    title: 'Setări',
    // The switches below stop emails only. The phone's settings stop notifications.
    notificationsSection: 'Emailuri de la Civiti',
    issueUpdates: 'Actualizări probleme',
    communityNews: 'Știri comunitate',
    monthlyDigest: 'Rezumat lunar',
    achievementsNotif: 'Realizări',
    accountSection: 'Cont',
    blockedUsersRow: 'Utilizatori blocați',
    aiSection: 'Asistență AI',
    aiReports: 'Completează și îmbunătățește sesizările cu AI',
    legalSection: 'Legal',
    privacyPolicy: 'Politica de confidențialitate',
    termsOfService: 'Termeni și condiții',
    communityGuidelines: 'Reguli comunitate',
    contact: 'Contact',
    contactFailed: (email: string) => `Nu am putut deschide aplicația de email. Scrie-ne la ${email}.`,
    dangerSection: 'Zona periculoasă',
    deleteAccount: 'Șterge contul',
    deleteConfirmTitle: 'Șterge contul',
    deleteConfirmMessage: (email: string) =>
      `Contul și datele tale personale vor fi șterse definitiv. Problemele, fotografiile și comentariile tale rămân, fără numele tău. O problemă aflată în verificare poate fi publicată și după aceea. Dacă vrei să le ștergem și pe ele, scrie-ne înainte la ${email}.`,
    deleteConfirmApple: 'Apple îți va cere să confirmi. Dacă după aceea Civiti mai apare în setările contului tău Apple, scoate-i accesul de acolo.',
    deleteConfirmYes: 'Da, șterge contul',
    deleteFailed: 'Ștergerea contului a eșuat. Încearcă din nou.',
    toggleFailed: 'Actualizarea setării a eșuat.',
  },

  // Asked once, before the first photos or texts go to the AI provider
  aiConsent: {
    title: 'Folosești ajutorul AI?',
    message:
      'La fiecare sesizare trimitem automat până la 4 fotografii către Anthropic (serviciul Claude), o companie din SUA, care propune textele, categoria și urgența și ne spune dacă se văd fețe sau numere de înmatriculare. Când ceri să îmbunătățim textul, trimitem tot acolo textul și categoria sesizării și primim o formulare mai clară. Pentru acest ajutor nu trimitem numele tău și nici locul ales pe hartă.\n\nPoți scrie totul și tu. Îți poți schimba alegerea în aplicație, la Profil, apoi Setări.',
    accept: 'Folosește AI',
    decline: 'Scriu eu',
  },

  // Notifications
  notifications: {
    permissionTitle: 'Notificări',
    permissionMessage: 'Dorești să primești notificări despre actualizările problemelor tale și realizări?',
    permissionAllow: 'Permite',
    permissionDeny: 'Nu acum',
    permissionDeniedTitle: 'Notificări dezactivate',
    permissionDeniedMessage:
      'Ca să primești notificări, permite-le în setările telefonului, apoi închide și redeschide aplicația.',
    registrationFailedTitle: 'Eroare la notificări',
    registrationFailed: 'Înregistrarea pentru notificări a eșuat.',
  },

  // Report
  report: {
    title: 'Raportează',
    reasonLabel: 'Motiv',
    detailsPlaceholder: 'Descrie motivul raportării...',
    submit: 'Trimite raportul',
    success: 'Raportul a fost trimis',
    alreadyReported: 'Ai raportat deja acest conținut',
    cannotReport: 'Nu poți raporta propriul conținut',
    reasons: {
      Spam: 'Spam',
      Harassment: 'Hărțuire',
      Inappropriate: 'Conținut inadecvat',
      Misinformation: 'Dezinformare',
      Other: 'Altele',
    },
  },

  // Blocked users
  blockedUsers: {
    title: 'Utilizatori blocați',
    empty: 'Nu ai blocat niciun utilizator',
    unblock: 'Deblochează',
    blockConfirmTitle: 'Blochează utilizatorul',
    blockConfirmMessage: (name: string) =>
      `Ești sigur că vrei să blochezi utilizatorul ${name}? Problemele și comentariile lui nu îți mai apar în listă, pe hartă și în discuții.`,
    blockConfirmYes: 'Da, blochează',
    blockSuccess: 'Utilizatorul a fost blocat',
    unblockSuccess: 'Utilizatorul a fost deblocat',
    blockAction: 'Blochează',
  },

  // Community guidelines
  communityGuidelines: {
    title: 'Reguli comunitate',
    intro:
      'Civiti este o platformă comunitară pentru raportarea și rezolvarea problemelor locale. Respectarea acestor reguli asigură un mediu constructiv pentru toți utilizatorii.',
    rules: [
      {
        title: 'Raportează probleme reale',
        body: 'Trimite doar probleme verificabile din comunitatea ta. Nu publica informații false sau înșelătoare.',
      },
      {
        title: 'Respectă ceilalți utilizatori',
        body: 'Comunicarea trebuie să fie civilizată. Hărțuirea, insultele și limbajul ofensator nu sunt tolerate.',
      },
      {
        title: 'Nu publica conținut inadecvat',
        body: 'Fotografiile și textele trebuie să fie relevante pentru problema raportată. Conținutul explicit, violent sau ofensator va fi eliminat.',
      },
      {
        title: 'Protejează datele personale',
        body: 'Nu publica informații personale ale altor persoane (adrese, numere de telefon, fotografii fără consimțământ).',
      },
      {
        title: 'Nu face spam',
        body: 'Evită duplicarea problemelor, comentariile repetitive sau promovarea comercială.',
      },
      {
        title: 'Folosește emailurile responsabil',
        body: 'Trimite emailuri către autorități doar prin funcționalitatea platformei și nu abuza de această funcție.',
      },
    ] as readonly { title: string; body: string }[],
    footer:
      'Încălcarea repetată a acestor reguli poate duce la suspendarea sau ștergerea contului. Raportează conținutul care încalcă regulile folosind butonul de raportare.',
  },

  // Placeholders
  placeholders: {
    email: 'Email',
    password: 'Parolă',
    name: 'Nume',
  },
} as const;
