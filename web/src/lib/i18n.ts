export type AppLanguage = "English" | "Hindi";

export interface UiCopy {
  // Header & branding
  brandTag: string;
  languageSwitchAria: string;

  // Hero & upload
  heroEyebrow: string;
  heroTitleStart: string;
  heroTitleHighlight: string;
  heroSubtitle: string;
  dropTitle: string;
  dropSubtitle: string;
  dropButton: string;
  limitsNote: string;
  safetyTitle: string;
  safetyBody: string;
  trySampleTitle: string;
  sampleGst: string;
  sampleBill: string;
  sampleLicence: string;
  startOver: string;

  // Preview & consent
  previewTitle: string;
  renderingPreview: string;
  zoomOut: string;
  zoomIn: string;
  rotate: string;
  pageLabel: string;
  qualityWarningTitle: string;
  qualityDark: string;
  qualityBlurry: string;
  qualityBoth: string;
  qualityMetricsLabel: string;
  detailsTitle: string;
  formatLabel: string;
  sizeLabel: string;
  pagesLabel: string;
  storageLabel: string;
  storageValue: string;
  consentLabel: string;
  explainButton: string;
  reExplainButton: string;
  explainingSpinner: string;

  // Top Status Strip
  statusExtractionLbl: string;
  statusDocTypeLbl: string;
  statusNoticeDateLbl: string;
  statusDeadlineLbl: string;
  statusAmountLbl: string;
  statusReady: string;
  statusVerified: string;
  statusManualReview: string;
  statusPartialVerification: string;
  statusConfirmDeadline: string;
  statusCheckPrefix: string;
  fieldNameNoticeDate: string;
  fieldNameResponsePeriod: string;
  fieldNameDueDate: string;
  fieldNameOtherDate: string;
  fieldNameAmount: string;
  statusExtracted: string;
  statusTextMatched: string;
  statusNeedsCheck: string;
  statusNeedsConfirmation: string;
  statusNotFound: string;
  statusUnavailable: string;

  // Results Panel
  aiSectionTitle: string;
  notLegalAdvice: string;
  aiReadyTitle: string;
  aiReadyHint: string;
  switchLangExplainHint: string;
  explainInCurrentLangBtn: string;
  aiModelTag: string;
  compressedTag: string;
  payloadTag: string;
  unsupportedDocTitle: string;
  unsupportedDocBody: string;
  summaryTitle: string;
  actionStepsTitle: string;
  deadlineBoxTitle: string;
  noticeDateLbl: string;
  responsePeriodLbl: string;
  explicitDueDateLbl: string;
  calculatedDeadlineLbl: string;
  otherDatesLbl: string;
  daysUnit: string;
  sourceLineLbl: string;
  matchedOcrLineLbl: string;
  amountsTitle: string;
  amountNotFound: string;
  currencyNote: string;

  // Verification badges & warnings
  verifiedBadge: string;
  mismatchBadge: string;
  notFoundText: string;
  verificationUnavailableText: string;
  verificationUnavailableBanner: string;
  mismatchBanner: string;
  assumptionBadge: string;
  assumptionNote: string;
  relativeMissingStartNote: string;
  unknownDeadlineEmpty: string;
  passedDeadlineTitle: string;
  passedDeadlineBody: string;

  // Collapsible OCR & technical details
  ocrSectionTitle: string;
  ocrCollapsedHint: string;
  ocrRunning: string;
  ocrProgressStage: string;
  ocrDoneTitle: string;
  ocrFailed: string;
  methodLabel: string;
  methodPdfDigital: string;
  methodPdfOcr: string;
  methodPdfMixed: string;
  methodImageOcr: string;
  fallbackNotice: string;
  maskedBanner: string;
  extractedTextTitle: string;
  extractedTextEmpty: string;
  charsCount: string;
  ocrLangModeLabel: string;
  ocrModeBilingual: string;
  ocrModeEnglish: string;
    timeTakenLabel: string;
  preprocessLabel: string;

  // Exports & Calendar (Phase 5)
  exportTitle: string;
  exportVerifiedBadge: string;
  exportUnverifiedBadge: string;
  exportPdfBtn: string;
  exportPrintPdfBtn: string;
  exportPrintHintHindi: string;
  exportCopyBtn: string;
  exportCopiedMsg: string;
  exportIcsSectionTitle: string;
  exportIcsDateLabel: string;
  exportIcsTitleLabel: string;
  exportIcsConfirmLabel: string;
  exportIcsBtn: string;
  exportIcsDisabledHint: string;
  exportIcsHiddenNotePassed: string;
  exportIcsHiddenNoteUnknown: string;
  printReportTitle: string;
  printDisclaimer: string;
  networkOfflineError: string;
  rateLimitError: string;
  timeoutError: string;
}

export const UI_COPY: Record<AppLanguage, UiCopy> = {
  English: {
    brandTag: "Zero Logs · In-Memory",
    languageSwitchAria: "Select display language",

    heroEyebrow: "NoticeSaathi · Plain-language notice decoder",
    heroTitleStart: "Understand notices ",
    heroTitleHighlight: "in plain language",
    heroSubtitle:
      "Upload a photo or PDF of a GST notice, shop licence letter, or electricity bill to get a simple summary, checklist, and verified dates.",
    dropTitle: "Drop your JPG, PNG, or PDF here",
    dropSubtitle: "Maximum 5 MB · Up to 3 pages · English & Hindi",
    dropButton: "Choose File",
    limitsNote: "JPG, PNG, PDF · Max 5 MB, 3 pages",
    safetyTitle: "Privacy & Safety",
    safetyBody:
      "Documents stay in browser memory and are never saved or logged. Blur Aadhaar, PAN, GSTIN, and account numbers before uploading; detected IDs are masked in displayed text. Informational only, not legal or tax advice.",
    trySampleTitle: "Try a sample PDF notice (anonymised)",
    sampleGst: "GST Notice (Sample)",
    sampleBill: "Electricity Bill (Sample)",
    sampleLicence: "Shop Licence (Sample)",
    startOver: "Start over",

    previewTitle: "Original Document",
    renderingPreview: "Rendering preview…",
    zoomOut: "Zoom −",
    zoomIn: "Zoom +",
    rotate: "Rotate",
    pageLabel: "Page {curr} of {total}",
    qualityWarningTitle: "Photo quality check",
    qualityDark: "This photo looks too dark. Retake in brighter light for better text recognition.",
    qualityBlurry: "This photo looks blurry. Hold the camera steady and retake a sharper photo.",
    qualityBoth: "This photo looks dark and blurry. Retake in bright light holding the camera steady.",
    qualityMetricsLabel: "Brightness {brightness} · Sharpness {sharpness}",
    detailsTitle: "Document Details",
    formatLabel: "Format",
    sizeLabel: "Size",
    pagesLabel: "Pages",
    storageLabel: "Storage",
    storageValue: "In-memory only",
    consentLabel:
      "I agree to send the unmasked original file or image (including any unblurred Aadhaar, PAN, GSTIN, or account numbers) to Google Gemini AI for explanation.",
    explainButton: "Explain Notice",
    reExplainButton: "Re-explain Notice",
    explainingSpinner: "Analyzing notice…",

    statusExtractionLbl: "Verification",
    statusDocTypeLbl: "Document type",
    statusNoticeDateLbl: "Notice date",
    statusDeadlineLbl: "Deadline",
    statusAmountLbl: "Amount",
    statusReady: "Ready to analyze",
    statusVerified: "Verified",
    statusManualReview: "Check original",
    statusPartialVerification: "Needs check",
    statusConfirmDeadline: "Confirm deadline",
    statusCheckPrefix: "Check: {fields}",
    fieldNameNoticeDate: "Notice date",
    fieldNameResponsePeriod: "Response period",
    fieldNameDueDate: "Due date",
    fieldNameOtherDate: "Other date",
    fieldNameAmount: "Amount",
    statusExtracted: "Identified",
    statusTextMatched: "Matched",
    statusNeedsCheck: "Needs check",
    statusNeedsConfirmation: "Confirm date",
    statusNotFound: "Not found",
    statusUnavailable: "Verification unavailable",

    aiSectionTitle: "Simple Explanation",
    notLegalAdvice: "Informational only · Not legal or tax advice",
    aiReadyTitle: "Ready to explain",
    aiReadyHint:
      "Tick the consent box under the document preview and click Explain Notice to generate the summary, action checklist, dates, and amounts.",
    switchLangExplainHint:
      "This notice has not been explained in English yet. Click below to translate the summary and steps—dates, amounts, and deadlines stay identical.",
    explainInCurrentLangBtn: "Explain in English",
    aiModelTag: "AI model",
    compressedTag: "compressed",
    payloadTag: "{size} sent",
    unsupportedDocTitle: "Unsupported document",
    unsupportedDocBody:
      "This file does not appear to be a tax notice, licence letter, utility bill, or official business notice.",
    summaryTitle: "Summary",
    actionStepsTitle: "Action Checklist",
    deadlineBoxTitle: "Deadline Breakdown",
    noticeDateLbl: "Notice Date",
    responsePeriodLbl: "Response Period",
    explicitDueDateLbl: "Explicit Due Date",
    calculatedDeadlineLbl: "Calculated Deadline",
    otherDatesLbl: "Other Dates",
    daysUnit: "{days} days",
    sourceLineLbl: "Original line",
    matchedOcrLineLbl: "Matched text",
    amountsTitle: "Amounts",
    amountNotFound: "Not found",
    currencyNote: "Currency",

    verifiedBadge: "Verified",
    mismatchBadge: "Please check the original",
    notFoundText: "Not found",
    verificationUnavailableText: "Verification unavailable",
    verificationUnavailableBanner:
      "Verification unavailable: Local text could not be read from this file, so dates and amounts could not be cross-checked independently.",
    mismatchBanner:
      "Please check the original: One or more dates, response periods, or amounts did not match their cited line in the extracted document text.",
    assumptionBadge: "Assumption · Confirm date",
    assumptionNote:
      "Calculated by adding {days} days to notice date {date}. The legal start date may depend on when the notice was served.",
    relativeMissingStartNote:
      "{days} days stated, but no notice start date was found — deadline left empty.",
    unknownDeadlineEmpty: "Not found (left empty)",
    passedDeadlineTitle: "Historical deadline detected",
    passedDeadlineBody:
      "The deadline ({date}) has already passed ({days} days ago). Check the relevant portal first to see whether it was already filed or resolved before taking further steps.",

    ocrSectionTitle: "Extracted text & technical details",
    ocrCollapsedHint: "Hidden by default · Click to inspect",
    ocrRunning: "Reading document text in your browser…",
    ocrProgressStage: "{stage} ({pct}%)",
    ocrDoneTitle: "Text ready",
    ocrFailed: "Could not extract text in the browser.",
    methodLabel: "Method",
    methodPdfDigital: "PDF digital text",
    methodPdfOcr: "Scanned PDF recognition",
    methodPdfMixed: "Mixed PDF (digital + scanned)",
    methodImageOcr: "Image text recognition",
    fallbackNotice: "Embedded PDF text was missing or unreadable on page(s) {pages}; browser text recognition ran instead.",
    maskedBanner: "Sensitive IDs masked before display: {types}",
    extractedTextTitle: "Extracted document text (masked)",
    extractedTextEmpty: "No readable text was detected. Check the original document carefully.",
    charsCount: "{count} chars",
    ocrLangModeLabel: "Recognition language",
    ocrModeBilingual: "Hindi + English",
    ocrModeEnglish: "English only",
    timeTakenLabel: "Time",
    preprocessLabel: "Image prep",

    exportTitle: "Export & Reminder",
    exportVerifiedBadge: "Verified",
    exportUnverifiedBadge: "Unverified",
    exportPdfBtn: "Download PDF Summary ({status})",
    exportPrintPdfBtn: "Print / Save as PDF ({status})",
    exportPrintHintHindi:
      "Opens your browser print dialog so you can save a clean Hindi/Devanagari PDF with full font shaping.",
    exportCopyBtn: "Copy Summary",
    exportCopiedMsg: "Copied to clipboard",
    exportIcsSectionTitle: "Calendar Reminder (.ics)",
    exportIcsDateLabel: "Confirmed deadline date",
    exportIcsTitleLabel: "Reminder title",
    exportIcsConfirmLabel:
      "I checked the original document and confirm this deadline date.",
    exportIcsBtn: "Download Calendar (.ics)",
    exportIcsDisabledHint:
      "Tick the confirmation checkbox above (with a valid future date) to download the .ics reminder.",
    exportIcsHiddenNotePassed:
      "Calendar reminder hidden because this deadline has already passed.",
    exportIcsHiddenNoteUnknown:
      "Calendar reminder hidden because no confirmed deadline date was found.",
    printReportTitle: "NoticeSaathi Summary Report",
    printDisclaimer: "Informational summary only · Not legal or tax advice.",
    networkOfflineError:
      "No internet connection or network error while contacting the server. Please check your connection and try again.",
    rateLimitError:
      "Too many requests right now. Please wait a minute and try again.",
    timeoutError:
      "The AI service took too long to respond. Please try again in a moment.",
  },
  Hindi: {
    brandTag: "कोई लॉग नहीं · सुरक्षित",
    languageSwitchAria: "भाषा चुनें",

    heroEyebrow: "NoticeSaathi · आसान भाषा में नोटिस जानकारी",
    heroTitleStart: "नोटिस को समझें ",
    heroTitleHighlight: "आसान भाषा में",
    heroSubtitle:
      "GST नोटिस, दुकान लाइसेंस पत्र या बिजली बिल की फ़ोटो या PDF अपलोड करें और सरल सारांश, जरूरी कदम और सत्यापित तारीखें देखें।",
    dropTitle: "अपना JPG, PNG या PDF यहाँ डालें",
    dropSubtitle: "अधिकतम 5 MB · अधिकतम 3 पेज · हिन्दी और अंग्रेज़ी",
    dropButton: "फ़ाइल चुनें",
    limitsNote: "JPG, PNG, PDF · अधिकतम 5 MB, 3 पेज",
    safetyTitle: "गोपनीयता और सुरक्षा",
    safetyBody:
      "दस्तावेज़ केवल ब्राउज़र मेमोरी में रहते हैं और कभी सेव या लॉग नहीं किए जाते। अपलोड से पहले आधार, PAN, GSTIN और खाता नंबर धुंधले करें; दिखाए गए टेक्स्ट में भी इन्हें छुपाया जाता है। यह कानूनी या कर सलाह नहीं है।",
    trySampleTitle: "नमूना PDF नोटिस आज़माएँ (नकली विवरण)",
    sampleGst: "GST नोटिस (नमूना)",
    sampleBill: "बिजली बिल (नमूना)",
    sampleLicence: "दुकान लाइसेंस (नमूना)",
    startOver: "नई शुरुआत करें",

    previewTitle: "मूल दस्तावेज़",
    renderingPreview: "पूर्वावलोकन लोड हो रहा है…",
    zoomOut: "ज़ूम −",
    zoomIn: "ज़ूम +",
    rotate: "घुमाएँ",
    pageLabel: "पेज {curr} / {total}",
    qualityWarningTitle: "फ़ोटो गुणवत्ता चेतावनी",
    qualityDark: "यह फ़ोटो काफ़ी अंधेरी है। साफ़ पहचान के लिए अच्छी रोशनी में फ़ोटो लें।",
    qualityBlurry: "यह फ़ोटो धुंधली है। कैमरा स्थिर रखकर साफ़ फ़ोटो दोबारा लें।",
    qualityBoth: "यह फ़ोटो अंधेरी और धुंधली दोनों है। रोशनी में साफ़ फ़ोटो लें।",
    qualityMetricsLabel: "चमक {brightness} · स्पष्टता {sharpness}",
    detailsTitle: "दस्तावेज़ विवरण",
    formatLabel: "फ़ॉर्मेट",
    sizeLabel: "आकार",
    pagesLabel: "पेज",
    storageLabel: "स्टोरेज",
    storageValue: "केवल ब्राउज़र मेमोरी",
    consentLabel:
      "मैं सहमत हूँ कि स्पष्टीकरण के लिए मूल बिना-छुपाई (unmasked) फ़ाइल या इमेज (आधार, PAN, GSTIN या खाता संख्या सहित, यदि पहले धुंधला न किया गया हो) Google Gemini AI को भेजी जाए।",
    explainButton: "नोटिस समझें",
    reExplainButton: "दोबारा समझाएँ",
    explainingSpinner: "नोटिस समझा जा रहा है…",

    statusExtractionLbl: "सत्यापन",
    statusDocTypeLbl: "दस्तावेज़ प्रकार",
    statusNoticeDateLbl: "नोटिस तारीख",
    statusDeadlineLbl: "अंतिम तारीख",
    statusAmountLbl: "राशि",
    statusReady: "तैयार",
    statusVerified: "सत्यापित",
    statusManualReview: "मूल जांचें",
    statusPartialVerification: "जांच आवश्यक",
    statusConfirmDeadline: "अंतिम तारीख की पुष्टि करें",
    statusCheckPrefix: "जांचें: {fields}",
    fieldNameNoticeDate: "नोटिस तारीख",
    fieldNameResponsePeriod: "जवाब अवधि",
    fieldNameDueDate: "अंतिम तारीख",
    fieldNameOtherDate: "अन्य तारीख",
    fieldNameAmount: "राशि",
    statusExtracted: "पहचाना गया",
    statusTextMatched: "मिलान हुआ",
    statusNeedsCheck: "जांच आवश्यक",
    statusNeedsConfirmation: "पुष्टि करें",
    statusNotFound: "नहीं मिला",
    statusUnavailable: "Verification unavailable",

    aiSectionTitle: "सरल व्याख्या",
    notLegalAdvice: "केवल जानकारी हेतु · कानूनी या कर सलाह नहीं",
    aiReadyTitle: "व्याख्या के लिए तैयार",
    aiReadyHint:
      "दस्तावेज़ पूर्वावलोकन के नीचे सहमति बॉक्स पर टिक करें और सारांश, कदम, तारीखें और राशि देखने के लिए 'नोटिस समझें' दबाएँ।",
    switchLangExplainHint:
      "यह नोटिस अभी हिन्दी में नहीं समझाया गया है। सारांश और कदम हिन्दी में देखने के लिए नीचे क्लिक करें — तारीखें, राशि और अंतिम तारीख बिल्कुल वही रहेंगी।",
    explainInCurrentLangBtn: "हिन्दी में समझाएँ",
    aiModelTag: "AI मॉडल",
    compressedTag: "कम्प्रेस्ड",
    payloadTag: "{size} भेजा गया",
    unsupportedDocTitle: "असमर्थित दस्तावेज़",
    unsupportedDocBody:
      "यह फ़ाइल GST नोटिस, लाइसेंस पत्र, बिजली बिल या आधिकारिक व्यापार सूचना नहीं लगती है।",
    summaryTitle: "सारांश",
    actionStepsTitle: "आवश्यक कदम",
    deadlineBoxTitle: "अंतिम तारीख विवरण",
    noticeDateLbl: "नोटिस की तारीख",
    responsePeriodLbl: "जवाब समय-सीमा",
    explicitDueDateLbl: "स्पष्ट अंतिम तारीख",
    calculatedDeadlineLbl: "गणना की गई अंतिम तारीख",
    otherDatesLbl: "अन्य तारीखें",
    daysUnit: "{days} दिन",
    sourceLineLbl: "मूल पंक्ति",
    matchedOcrLineLbl: "मिलाया गया टेक्स्ट",
    amountsTitle: "राशि",
    amountNotFound: "नहीं मिला (Not found)",
    currencyNote: "मुद्रा",

    verifiedBadge: "सत्यापित",
    mismatchBadge: "कृपया मूल दस्तावेज़ जांचें",
    notFoundText: "नहीं मिला",
    verificationUnavailableText: "Verification unavailable",
    verificationUnavailableBanner:
      "Verification unavailable: इस दस्तावेज़ से स्थानीय टेक्स्ट नहीं पढ़ा जा सका, इसलिए तारीखों और राशि का स्वतंत्र मिलान नहीं हो पाया।",
    mismatchBanner:
      "कृपया मूल दस्तावेज़ जांचें: एक या अधिक तारीख, जवाब अवधि या राशि निकाले गए टेक्स्ट की मूल पंक्ति से मेल नहीं खाती।",
    assumptionBadge: "अनुमानित · पुष्टि आवश्यक",
    assumptionNote:
      "नोटिस की तारीख {date} में {days} दिन जोड़कर गणना की गई है। वास्तविक समय नोटिस मिलने की तारीख पर निर्भर हो सकता है।",
    relativeMissingStartNote:
      "{days} दिन लिखे हैं, लेकिन नोटिस की तारीख नहीं मिली — अंतिम तारीख खाली रखी गई है।",
    unknownDeadlineEmpty: "अंतिम तारीख नहीं मिली (खाली रखा गया)",
    passedDeadlineTitle: "पुरानी समय-सीमा मिली",
    passedDeadlineBody:
      "अंतिम तारीख ({date}) पहले ही बीत चुकी है ({days} दिन पहले)। आगे कोई कदम उठाने से पहले संबंधित पोर्टल पर जांच लें कि मामला पहले ही निपट चुका है या नहीं।",

    ocrSectionTitle: "निकाला गया टेक्स्ट और तकनीकी विवरण",
    ocrCollapsedHint: "डिफ़ॉल्ट रूप से बंद · देखने के लिए क्लिक करें",
    ocrRunning: "आपके ब्राउज़र में दस्तावेज़ पढ़ा जा रहा है…",
    ocrProgressStage: "{stage} ({pct}%)",
    ocrDoneTitle: "टेक्स्ट तैयार",
    ocrFailed: "ब्राउज़र में टेक्स्ट नहीं पढ़ा जा सका।",
    methodLabel: "तरीका",
    methodPdfDigital: "PDF डिजिटल टेक्स्ट",
    methodPdfOcr: "स्कैन PDF पहचान",
    methodPdfMixed: "मिश्रित PDF (डिजिटल + स्कैन)",
    methodImageOcr: "इमेज टेक्स्ट पहचान",
    fallbackNotice: "पेज {pages} पर डिजिटल PDF टेक्स्ट खाली या अस्पष्ट था, इसलिए ब्राउज़र टेक्स्ट पहचान चलाई गई।",
    maskedBanner: "दिखाने से पहले संवेदनशील पहचान छुपाई गई: {types}",
    extractedTextTitle: "दस्तावेज़ से निकाला गया टेक्स्ट (सुरक्षित)",
    extractedTextEmpty: "पढ़ने योग्य टेक्स्ट नहीं मिला। कृपया मूल दस्तावेज़ ध्यान से जांचें।",
    charsCount: "{count} अक्षर",
    ocrLangModeLabel: "टेक्स्ट पहचान भाषा",
    ocrModeBilingual: "हिन्दी + अंग्रेज़ी",
    ocrModeEnglish: "केवल अंग्रेज़ी",
    timeTakenLabel: "समय",
    preprocessLabel: "इमेज तैयारी",

    exportTitle: "डाउनलोड और रिमाइंडर",
    exportVerifiedBadge: "सत्यापित (Verified)",
    exportUnverifiedBadge: "असत्यापित (Unverified)",
    exportPdfBtn: "PDF सारांश डाउनलोड करें ({status})",
    exportPrintPdfBtn: "PDF प्रिंट / सेव करें ({status})",
    exportPrintHintHindi:
      "हिन्दी देवनागरी अक्षर बिल्कुल साफ़ रहें, इसलिए ब्राउज़र प्रिंट डायलॉग से 'Save as PDF' चुनकर PDF सेव करें।",
    exportCopyBtn: "सारांश कॉपी करें",
    exportCopiedMsg: "क्लिपबोर्ड पर कॉपी हो गया",
    exportIcsSectionTitle: "कैलेंडर रिमाइंडर (.ics)",
    exportIcsDateLabel: "पुष्ट की गई अंतिम तारीख",
    exportIcsTitleLabel: "रिमाइंडर शीर्षक",
    exportIcsConfirmLabel:
      "मैंने मूल दस्तावेज़ से इस अंतिम तारीख की जांच और पुष्टि कर ली है।",
    exportIcsBtn: "कैलेंडर रिमाइंडर (.ics) डाउनलोड करें",
    exportIcsDisabledHint:
      ".ics डाउनलोड करने के लिए ऊपर बॉक्स पर टिक करें और आने वाली (भविष्य की) तारीख चुनें।",
    exportIcsHiddenNotePassed:
      "कैलेंडर रिमाइंडर छुपाया गया है क्योंकि यह अंतिम तारीख पहले ही बीत चुकी है।",
    exportIcsHiddenNoteUnknown:
      "कैलेंडर रिमाइंडर छुपाया गया है क्योंकि कोई स्पष्ट अंतिम तारीख नहीं मिली।",
    printReportTitle: "NoticeSaathi सारांश रिपोर्ट",
    printDisclaimer: "केवल जानकारी हेतु · यह कानूनी या कर सलाह नहीं है।",
    networkOfflineError:
      "इंटरनेट कनेक्शन नहीं है या सर्वर से संपर्क करने में नेटवर्क त्रुटि हुई। कृपया अपना इंटरनेट जांचें और फिर प्रयास करें।",
    rateLimitError:
      "अभी बहुत अधिक अनुरोध हो गए हैं। कृपया एक मिनट बाद फिर प्रयास करें।",
    timeoutError:
      "AI सेवा से जवाब आने में अधिक समय लगा। कृपया थोड़ी देर बाद फिर प्रयास करें।",
  },
};

export const HINDI_VALIDATION_ERRORS: Record<string, string> = {
  empty_file: "अपलोड की गई फ़ाइल खाली है। कृपया एक सही JPG, PNG या PDF अपलोड करें।",
  unsupported_type: "यह फ़ाइल प्रकार समर्थित नहीं है। कृपया केवल JPG, PNG या PDF अपलोड करें।",
  file_too_large: "फ़ाइल का आकार 5 MB से अधिक है। कृपया 5 MB तक की फ़ाइल अपलोड करें।",
  image_wrong_format: "अमान्य इमेज फ़ॉर्मेट। कृपया सही JPG या PNG फ़ाइल अपलोड करें।",
  image_corrupted: "यह इमेज पढ़ी नहीं जा सकी। कृपया सही JPG या PNG फ़ाइल अपलोड करें।",
  pdf_wrong_format: "यह मान्य PDF दस्तावेज़ नहीं है।",
  pdf_encrypted: "यह PDF पासवर्ड से सुरक्षित है। कृपया बिना पासवर्ड वाली PDF अपलोड करें।",
  pdf_corrupted: "यह PDF पढ़ी नहीं जा सकी। कृपया जांचें कि फ़ाइल खराब नहीं है।",
  pdf_empty: "इस PDF में कोई पेज नहीं है। कृपया सही दस्तावेज़ अपलोड करें।",
  pdf_too_many_pages: "इस PDF में 3 से अधिक पेज हैं। अधिकतम 3 पेज की अनुमति है।",
};
