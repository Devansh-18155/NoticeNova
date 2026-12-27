"""NoticeSaathi Streamlit app — Two-panel dark document intelligence workspace."""

from datetime import date
import hashlib
import html
from pathlib import Path
from urllib.parse import quote

from dotenv import load_dotenv
import streamlit as st

from src.extract import (
    ImageQualityResult,
    MaskingResult,
    ValidationResult,
    check_image_quality,
    extract_text,
    mask_sensitive_data,
    render_pdf_page_image,
    transform_preview_image,
    validate_upload,
)
from src.llm import (
    DailyUsageTracker,
    LLMError,
    explain_document,
    get_mime_type,
    get_usage_limits,
)
from src.reminder import (
    build_ics_reminder,
    build_pdf_reminder,
    build_plain_summary_report,
    extract_notice_date_item,
    suggest_deadline,
)
from src.schema import NOT_FOUND, NoticeExplanation
from src.verify import (
    FieldStatusSummary,
    VerificationReport,
    VerifiedItem,
    build_field_status_summary,
    get_overall_verification_status,
    record_feedback,
    verify_explanation,
)

SAMPLES_DIR = Path(__file__).resolve().parent / "samples"
SAMPLE_OPTIONS = [
    ("sample_gst_notice.pdf", "sample_gst"),
    ("sample_electricity_bill.pdf", "sample_bill"),
    ("sample_shop_licence.pdf", "sample_licence"),
]

load_dotenv(override=True)

METHOD_LABELS = {
    "English": {
        "pypdf": "PDF text extraction (pypdf)",
        "ocr_image": "Image OCR (Tesseract)",
        "ocr_pdf": "Scanned PDF OCR (pdf2image + Tesseract)",
        "pypdf+ocr_pdf": "Mixed PDF (pypdf + Tesseract OCR)",
    },
    "Hindi": {
        "pypdf": "पीडीएफ टेक्स्ट निष्कर्षण (pypdf)",
        "ocr_image": "इमेज OCR (Tesseract)",
        "ocr_pdf": "स्कैन की गई पीडीएफ OCR (pdf2image + Tesseract)",
        "pypdf+ocr_pdf": "मिश्रित पीडीएफ (pypdf + Tesseract OCR)",
    },
}

HINDI_VALIDATION_ERRORS = {
    "empty_file": "अपलोड की गई फ़ाइल खाली है। कृपया एक सही JPG, PNG या PDF अपलोड करें।",
    "unsupported_type": "यह फ़ाइल प्रकार समर्थित नहीं है। कृपया केवल JPG, PNG या PDF अपलोड करें।",
    "file_too_large": "फ़ाइल का आकार 5 MB से अधिक है। कृपया 5 MB तक की फ़ाइल अपलोड करें।",
    "pdf_encrypted": "यह PDF पासवर्ड से सुरक्षित है। कृपया बिना पासवर्ड वाली PDF अपलोड करें।",
    "pdf_corrupted": "यह PDF पढ़ी नहीं जा सकी। कृपया जांचें कि फ़ाइल खराब नहीं है।",
    "pdf_empty": "इस PDF में कोई पेज नहीं है। कृपया सही दस्तावेज़ अपलोड करें।",
    "pdf_too_many_pages": "इस PDF में 3 से अधिक पेज हैं। अधिकतम 3 पेज की अनुमति है।",
    "image_corrupted": "यह इमेज पढ़ी नहीं जा सकी। कृपया सही JPG या PNG फ़ाइल अपलोड करें।",
    "image_wrong_format": "अमान्य इमेज फ़ॉर्मेट। केवल JPG और PNG इमेज समर्थित हैं।",
}

HINDI_LLM_ERRORS = {
    "missing_key": "GEMINI_API_KEY सेट नहीं है। कृपया .env फ़ाइल या Streamlit Secrets में अपनी API कुंजी जोड़ें।",
    "auth_error": "GEMINI_API_KEY अमान्य है या अनुमति नहीं है। कृपया अपनी API कुंजी जांचें।",
    "rate_limit": "AI सेवा की सीमा (rate limit/quota) पूरी हो गई है। कृपया थोड़ी देर बाद फिर प्रयास करें।",
    "timeout": "AI सेवा से जवाब मिलने में समय लग रहा है या वह व्यस्त है। कृपया कुछ देर बाद फिर प्रयास करें।",
    "empty_response": "AI मॉडल से खाली जवाब मिला। कृपया फिर से प्रयास करें।",
    "validation_error": "AI का जवाब सही फ़ॉर्मेट में नहीं आया। कृपया फिर से प्रयास करें।",
    "model_not_found": "कॉन्फ़िगर किया गया Gemini मॉडल उपलब्ध नहीं है। कृपया .env या Streamlit Secrets में GEMINI_MODEL अपडेट करें (जैसे gemini-3.5-flash-lite)।",
}

UI_COPY = {
    "English": {
        "brand_tagline": "Zero Logs · In-Memory",
        "eyebrow_left": "NoticeSaathi AI",
        "eyebrow_right": "your shop notices now speak plain words",
        "hero_sans": "Understand",
        "hero_serif": "at the speed of clarity",
        "hero_subtitle": "One quick upload to decode GST notices, shop licence letters, & electricity bills.",
        "card_pill": "NoticeSaathi · Plain-language notice decoder",
        "card_footer_left": "In-memory only · Never saved",
        "card_footer_right": "JPG, PNG, PDF · Max 5 MB, 3 pages",
        "safety_note_bold": "Before you upload",
        "safety_note_body": (
            "Blur Aadhaar, PAN, and bank account numbers first. Files are sent to an AI provider "
            "for explanation, never saved or logged, and this is not legal or tax advice."
        ),
        "uploader_label": "Drop your notice or bill here",
        "upload_new_label": "Upload another document",
        "doc_ready_title": "Uploaded Document",
        "status_ready": "READY",
        "status_verified": "VERIFIED",
        "status_check": "CHECK ORIGINAL",
        "details_heading": "DETAILS",
        "detail_format": "Format",
        "detail_size": "File size",
        "detail_check": "Cross-check",
        "detail_privacy": "Storage",
        "detail_privacy_val": "In-memory only",
        "page_singular": "page",
        "page_plural": "pages",
        "check_ready": "Active (text extracted)",
        "check_unavailable": "Manual check needed",
        "extract_spinner": "Reading document...",
        "extract_unexpected": "Could not read text cleanly from this file. You can still try AI explanation.",
        "details_expander": "Extracted text & technical details",
        "extraction_method_label": "Method",
        "ocr_lang_label": "OCR language",
        "no_text_note": "No local text was extracted (images/scans need Tesseract OCR locally).",
        "explain_btn": "Explain Notice",
        "re_explain_btn": "Re-explain Notice",
        "ai_spinner": "Analyzing document...",
        "awaiting_title": "READY TO ANALYZE",
        "awaiting_body": "Click **Explain Notice** on the left panel to generate a short summary, numbered action checklist, verified dates, and amounts.",
        "mismatch_banner": (
            "**Please check the original:** One or more dates or amounts could not be verified "
            "against separately extracted text."
        ),
        "summary_kicker": "SUMMARY",
        "actions_kicker": "ACTION CHECKLIST",
        "dates_kicker": "KEY DATES",
        "amounts_kicker": "AMOUNTS",
        "deadline_tag": "Deadline",
        "original_line": "Original line",
        "verified_badge": "Verified",
        "mismatch_badge": "Please check the original",
        "not_found_display": "Not found",
        "amount_not_specified": "Not specified in notice",
        "reminder_title_prefix": "Reminder Summary (PDF)",
        "reminder_explicit": "Due {date_str}",
        "reminder_calc": "Suggested {date_str} ({days} days from {base_str})",
        "reminder_rel_only": "Within {days} days (pick date)",
        "reminder_none_short": "Set reminder",
        "reminder_calc_note": "Calculated as **{days} days** from notice date **{base_str}** — confirm against receipt date and your original notice.",
        "reminder_explicit_note": "Suggested deadline: **{date_str}** — please confirm against your original notice.",
        "reminder_rel_only_note": "This notice asks for action within **{days} days**, but no start date was found. Please pick the exact due date below.",
        "reminder_none_note": "No deadline date was found in this document. Pick a date manually if you want a reminder.",
        "reminder_date_label": "Deadline date",
        "reminder_title_label": "Reminder title",
        "reminder_confirm": "I have checked the original document and confirm this deadline date.",
        "reminder_download": "Download Reminder (PDF)",
        "reminder_hint": "Tick the confirmation box to unlock `PDF` download.",
        "quality_too_dark": "Photo looks **too dark** — please take a brighter photo for more accurate reading.",
        "quality_blurry": "Photo looks **blurry** — please upload a sharper, clearer photo for best results.",
        "quality_both": "Photo looks **too dark and blurry** — please upload a brighter, sharper photo.",
        "pii_warning": (
            "Sensitive data detected ({types}) and masked in the extracted text. "
            "**Note:** The original uploaded image/PDF still contains these numbers unless you hide or blur them before uploading."
        ),
        "detail_usage": "Session usage",
        "session_limit_reached": "Session usage limit reached ({used}/{limit} requests) to control API costs. Refresh the page later to continue.",
        "daily_limit_reached": "Daily usage limit reached ({used}/{limit} requests) to control API costs. Please try again tomorrow.",
        "overall_verified": "Verified",
        "overall_manual": "Date needs checking",
        "overall_extraction": "Date needs checking",
        "overall_ready": "Ready to analyze",
        "overall_verified_desc": "Dates and amounts matched the separately extracted document text.",
        "overall_manual_desc": "One or more details could not be automatically verified — check the original document.",
        "overall_extraction_desc": "Local text could not be extracted for automatic cross-checking — verify the original manually.",
        "overall_ready_desc": "Local text extracted. Click Explain Notice to generate the summary.",
        "fullscreen_title": "Full-Screen Document Preview",
        "fullscreen_btn": "Full screen",
        "zoom_label": "Zoom",
        "zoom_out_btn": "Zoom -",
        "zoom_in_btn": "Zoom +",
        "rotate_btn": "Rotate",
        "page_of": "Page {curr} of {total}",
        "deadline_kicker": "DEADLINE BREAKDOWN",
        "notice_date_label": "Notice date",
        "response_period_label": "Stated response period",
        "calculated_date_label": "Calculated date",
        "explicit_due_label": "Stated due date",
        "calc_confirm_tag": "Calculated date — requires confirmation",
        "deadline_passed_tag": "Historical deadline",
        "deadline_passed_title": "Historical deadline detected",
        "deadline_passed_banner": (
            "**Historical deadline detected:** The calculated date ({date_str}) is in the past. "
            "Check whether the notice was previously served, whether the return was filed, and whether any action remains pending."
        ),
        "calc_assumption_note": (
            "Assumed **{days} days** are counted from the notice date (**{base_str}**). "
            "The legal start date may depend on when the notice was actually served — please verify."
        ),
        "days_unit": "{days} days",
        "not_specified": "Not specified",
        "export_kicker": "EXPORT & SHARE",
        "export_pdf_btn": "Download PDF",
        "export_copy_btn": "Copy Summary",
        "export_ics_btn": "Calendar (.ics)",
        "export_share_btn": "Share Report",
        "export_locked_reason": "Disabled until you tick the deadline confirmation box above.",
        "calendar_extra_confirm": "I understand this date is calculated or historical and still want to download a calendar reminder.",
        "calendar_locked_reason": "Calendar (.ics) requires confirming this calculated/historical date first.",
        "share_whatsapp": "Share via WhatsApp",
        "share_email": "Share via Email",
        "share_note": "Sensitive Aadhaar, PAN, and account numbers are masked in exported/shared text.",
        "try_sample_label": "Try a sample notice (no file needed)",
        "sample_gst": "GST Notice",
        "sample_bill": "Electricity Bill",
        "sample_licence": "Shop Licence",
        "consent_label": "I have hidden personal IDs (Aadhaar/PAN/account no.) and agree to send this file to the AI provider.",
        "consent_hint": "Tick the consent box above before sending to AI.",
        "start_over_label": "Start over",
        "unsupported_title": "Unsupported document",
        "unsupported_body": "This file does not look like a GST/official notice, shop licence letter, or electricity bill. Please upload a valid notice or bill.",
        "feedback_question": "Was this explanation accurate?",
        "feedback_correct": "Correct",
        "feedback_issue_btn": "Report an issue",
        "feedback_issue_prompt": "What was incorrect?",
        "fb_incorrect_summary": "Incorrect summary",
        "fb_wrong_date": "Wrong date",
        "fb_incorrect_action_steps": "Incorrect action steps",
        "fb_missing_information": "Missing information",
        "feedback_thanks": "Feedback saved ({choice}) — thank you!",
        "status_extraction_lbl": "Extraction",
        "status_doc_cls_lbl": "Classification",
        "status_notice_date_lbl": "Notice date",
        "status_deadline_lbl": "Response deadline",
        "status_amount_lbl": "Amount",
        "val_partial_verification": "Date needs checking",
        "val_verified": "Verified",
        "val_extracted": "Type identified",
        "val_text_matched": "Text matched",
        "val_needs_check": "Date needs checking",
        "val_needs_confirmation": "Needs confirmation",
        "val_not_found": "Not found",
        "export_pdf_primary": "Download Summary as PDF",
        "other_dates_kicker": "OTHER DATES IN NOTICE",
        "field_table_kicker": "FIELD VERIFICATION STATUS",
        "col_field": "Extracted field",
        "col_value": "Extracted value",
        "col_status": "Verification status",
        "doc_type_row_label": "Document type",
        "amount_row_label": "Amount",
        "historical_action_guidance": (
            "**Past notice guidance:** First check on the GST portal whether this return was already filed. "
            "If it's still pending, contact an accountant."
        ),
        "pdf_verified_note": "Verified against extracted text",
        "pdf_unverified_note": "Unverified — please check the original notice",
    },
    "Hindi": {
        "brand_tagline": "सेव नहीं होता · केवल मेमोरी",
        "eyebrow_left": "NoticeSaathi AI",
        "eyebrow_right": "आपकी दुकान के नोटिस अब आसान भाषा में",
        "hero_sans": "समझें",
        "hero_serif": "हर नोटिस बिल्कुल साफ शब्दों में",
        "hero_subtitle": "GST नोटिस, दुकान लाइसेंस पत्र और बिजली बिल को एक अपलोड में सरल भाषा में समझें।",
        "card_pill": "NoticeSaathi · आसान नोटिस व्याख्या",
        "card_footer_left": "केवल मेमोरी में · कभी सेव नहीं",
        "card_footer_right": "JPG, PNG, PDF · अधिकतम 5 MB, 3 पेज",
        "safety_note_bold": "अपलोड करने से पहले",
        "safety_note_body": (
            "आधार, पैन और बैंक खाता नंबर धुंधला कर दें। फ़ाइल केवल समझाने के लिए AI सेवा को भेजी जाती है, "
            "कभी सेव या लॉग नहीं होती, और यह कानूनी या टैक्स सलाह नहीं है।"
        ),
        "uploader_label": "अपना नोटिस या बिल यहाँ अपलोड करें",
        "upload_new_label": "दूसरा दस्तावेज़ अपलोड करें",
        "doc_ready_title": "अपलोड किया गया दस्तावेज़",
        "status_ready": "तैयार",
        "status_verified": "सत्यापित",
        "status_check": "मूल दस्तावेज़ जांचें",
        "details_heading": "विवरण (DETAILS)",
        "detail_format": "प्रकार",
        "detail_size": "फ़ाइल आकार",
        "detail_check": "क्रॉस-चेक",
        "detail_privacy": "स्टोरेज",
        "detail_privacy_val": "केवल मेमोरी में",
        "page_singular": "पेज",
        "page_plural": "पेज",
        "check_ready": "सक्रिय (टेक्स्ट निकला)",
        "check_unavailable": "मैन्युअल जांच जरूरी",
        "extract_spinner": "दस्तावेज़ पढ़ा जा रहा है...",
        "extract_unexpected": "इस फ़ाइल से टेक्स्ट नहीं निकल सका। आप फिर भी AI से समझ सकते हैं।",
        "details_expander": "निकाला गया टेक्स्ट और तकनीकी जानकारी",
        "extraction_method_label": "तरीका",
        "ocr_lang_label": "OCR भाषा",
        "no_text_note": "स्थानीय रूप से कोई टेक्स्ट नहीं निकला (इमेज/स्कैन के लिए Tesseract OCR जरूरी है)।",
        "explain_btn": "नोटिस समझाएं",
        "re_explain_btn": "फिर से समझाएं",
        "ai_spinner": "दस्तावेज़ का विश्लेषण हो रहा है...",
        "awaiting_title": "विश्लेषण के लिए तैयार",
        "awaiting_body": "संक्षिप्त सारांश, क्रमांकित कार्य-सूची, सत्यापित तारीख़ें और रकम देखने के लिए बाईं ओर **नोटिस समझाएं** दबाएं।",
        "mismatch_banner": (
            "**कृपया मूल दस्तावेज़ जांचें (Please check the original):** एक या अधिक तारीख़ें या रकम "
            "अलग से निकाले गए टेक्स्ट से सत्यापित नहीं हो सकीं।"
        ),
        "summary_kicker": "सारांश (SUMMARY)",
        "actions_kicker": "कार्य-सूची (ACTION CHECKLIST)",
        "dates_kicker": "मुख्य तारीख़ें",
        "amounts_kicker": "रकम (AMOUNTS)",
        "deadline_tag": "अंतिम तारीख़",
        "original_line": "मूल पंक्ति",
        "verified_badge": "सत्यापित",
        "mismatch_badge": "कृपया मूल दस्तावेज़ जांचें",
        "not_found_display": "नहीं मिला",
        "amount_not_specified": "नोटिस में उल्लेख नहीं है",
        "reminder_title_prefix": "रिमाइंडर सारांश (PDF)",
        "reminder_explicit": "अंतिम तारीख़ {date_str}",
        "reminder_calc": "संभावित {date_str} ({base_str} से {days} दिन)",
        "reminder_rel_only": "{days} दिनों के भीतर (तारीख़ चुनें)",
        "reminder_none_short": "रिमाइंडर सेट करें",
        "reminder_calc_note": "नोटिस की तारीख़ **{base_str}** से **{days} दिन** जोड़कर गणना की गई — कृपया मूल नोटिस से मिलाएं।",
        "reminder_explicit_note": "संभावित अंतिम तारीख़: **{date_str}** — कृपया मूल नोटिस से पुष्टि करें।",
        "reminder_rel_only_note": "इस नोटिस में **{days} दिनों** के भीतर कार्रवाई करने को कहा गया है, पर शुरुआती तारीख़ नहीं मिली। कृपया नीचे सही तारीख़ चुनें।",
        "reminder_none_note": "इस दस्तावेज़ में कोई अंतिम तारीख़ नहीं मिली। रिमाइंडर के लिए तारीख़ खुद चुनें।",
        "reminder_date_label": "अंतिम तारीख़",
        "reminder_title_label": "रिमाइंडर शीर्षक",
        "reminder_confirm": "मैंने मूल दस्तावेज़ देख लिया है और मैं इस अंतिम तारीख़ की पुष्टि करता/करती हूँ।",
        "reminder_download": "रिमाइंडर डाउनलोड करें (PDF)",
        "reminder_hint": "`PDF` डाउनलोड करने के लिए ऊपर पुष्टि बॉक्स पर टिक करें।",
        "quality_too_dark": "फ़ोटो बहुत **अंधेरी** लग रही है — बेहतर परिणाम के लिए कृपया रोशनी में साफ़ फ़ोटो लें।",
        "quality_blurry": "फ़ोटो **धुंधली (blurry)** लग रही है — सटीक पढ़ाई के लिए कृपया साफ़ फ़ोटो अपलोड करें।",
        "quality_both": "फ़ोटो बहुत **अंधेरी और धुंधली** लग रही है — कृपया रोशनी में साफ़ फ़ोटो अपलोड करें।",
        "pii_warning": (
            "निकाले गए टेक्स्ट में संवेदनशील जानकारी ({types}) मिली और उसे छिपा (mask) दिया गया है। "
            "**ध्यान दें:** मूल अपलोड की गई फ़ाइल में यह जानकारी अभी भी मौजूद है जब तक आप अपलोड से पहले उसे धुंधला न करें।"
        ),
        "detail_usage": "सेशन उपयोग",
        "session_limit_reached": "API लागत नियंत्रित करने के लिए सेशन सीमा ({used}/{limit} अनुरोध) पूरी हो गई है।",
        "daily_limit_reached": "API लागत नियंत्रित करने के लिए आज की दैनिक सीमा ({used}/{limit} अनुरोध) पूरी हो गई है। कृपया कल फिर प्रयास करें।",
        "overall_verified": "सत्यापित (Verified)",
        "overall_manual": "तारीख़ जांचनी होगी",
        "overall_extraction": "तारीख़ जांचनी होगी",
        "overall_ready": "विश्लेषण के लिए तैयार",
        "overall_verified_desc": "तारीख़ें और रकम अलग से निकाले गए टेक्स्ट से मेल खाती हैं।",
        "overall_manual_desc": "एक या अधिक जानकारी अपने-आप सत्यापित नहीं हो सकी — मूल दस्तावेज़ जांचें।",
        "overall_extraction_desc": "ऑटो क्रॉस-चेकिंग के लिए स्थानीय टेक्स्ट नहीं निकल सका — मूल दस्तावेज़ से मिलाएं।",
        "overall_ready_desc": "स्थानीय टेक्स्ट तैयार है। विवरण देखने के लिए नोटिस समझाएं दबाएं।",
        "fullscreen_title": "फ़ुल-स्क्रीन दस्तावेज़ पूर्वावलोकन",
        "fullscreen_btn": "फ़ुल स्क्रीन",
        "zoom_label": "ज़ूम",
        "zoom_out_btn": "ज़ूम -",
        "zoom_in_btn": "ज़ूम +",
        "rotate_btn": "घुमाएं",
        "page_of": "पेज {curr} / {total}",
        "deadline_kicker": "अंतिम तारीख़ विवरण (DEADLINE)",
        "notice_date_label": "नोटिस की तारीख़",
        "response_period_label": "निर्धारित जवाब अवधि",
        "calculated_date_label": "गणना की गई तारीख़",
        "explicit_due_label": "निर्धारित अंतिम तारीख़",
        "calc_confirm_tag": "गणना की गई तारीख़ — पुष्टि जरूरी",
        "deadline_passed_tag": "पुरानी अंतिम तारीख़",
        "deadline_passed_title": "पुरानी अंतिम तारीख़ मिली",
        "deadline_passed_banner": (
            "**पुरानी अंतिम तारीख़ मिली:** गणना की गई तारीख़ ({date_str}) बीत चुकी है। "
            "जांचें कि नोटिस पहले प्राप्त हुआ था या नहीं, रिटर्न दाखिल हो चुका है या नहीं, और क्या कोई कार्रवाई अभी बाकी है।"
        ),
        "calc_assumption_note": (
            "यह गणना नोटिस की तारीख़ (**{base_str}**) से **{days} दिन** मानकर की गई है। "
            "कानूनी समय-सीमा नोटिस प्राप्त होने की तारीख़ पर निर्भर कर सकती है — कृपया मूल नोटिस से पुष्टि करें।"
        ),
        "days_unit": "{days} दिन",
        "not_specified": "उल्लेख नहीं",
        "export_kicker": "एक्सपोर्ट और शेयर (EXPORT & SHARE)",
        "export_pdf_btn": "PDF डाउनलोड",
        "export_copy_btn": "सारांश कॉपी करें",
        "export_ics_btn": "कैलेंडर (.ics)",
        "export_share_btn": "रिपोर्ट शेयर करें",
        "share_whatsapp": "WhatsApp पर शेयर करें",
        "share_email": "ईमेल से शेयर करें",
        "share_note": "कॉपी/शेयर किए गए टेक्स्ट में आधार, पैन और खाता नंबर पहले से छिपे (masked) रहते हैं।",
        "try_sample_label": "सैंपल नोटिस आज़माएं (बिना फ़ाइल अपलोड किए)",
        "sample_gst": "GST नोटिस",
        "sample_bill": "बिजली बिल",
        "sample_licence": "शॉप लाइसेंस",
        "consent_label": "मैंने आधार/पैन/खाता नंबर छिपा दिए हैं और व्याख्या के लिए फ़ाइल AI सेवा को भेजने की सहमति देता/देती हूँ।",
        "consent_hint": "AI को भेजने से पहले ऊपर सहमति बॉक्स पर टिक करें।",
        "start_over_label": "फिर से शुरू करें (Start over)",
        "unsupported_title": "असमर्थित दस्तावेज़ (Unsupported document)",
        "unsupported_body": "यह फ़ाइल कोई GST नोटिस, दुकान लाइसेंस पत्र या बिजली बिल नहीं लगती। कृपया सही नोटिस या बिल अपलोड करें।",
        "feedback_question": "क्या यह व्याख्या सही थी?",
        "feedback_correct": "सही (Correct)",
        "feedback_issue_btn": "गलती बताएं",
        "feedback_issue_prompt": "क्या गलत था?",
        "fb_incorrect_summary": "गलत सारांश",
        "fb_wrong_date": "गलत तारीख़",
        "fb_incorrect_action_steps": "गलत कार्य-सूची",
        "fb_missing_information": "अधूरी जानकारी",
        "feedback_thanks": "फीडबैक सेव हुआ ({choice}) — धन्यवाद!",
        "status_extraction_lbl": "निष्कर्षण",
        "status_doc_cls_lbl": "दस्तावेज़ पहचान",
        "status_notice_date_lbl": "नोटिस की तारीख़",
        "status_deadline_lbl": "जवाब की अंतिम तारीख़",
        "status_amount_lbl": "रकम",
        "val_partial_verification": "तारीख़ जांचनी होगी",
        "val_verified": "सत्यापित",
        "val_extracted": "प्रकार पहचाना गया",
        "val_text_matched": "टेक्स्ट से मिला",
        "val_needs_check": "तारीख़ जांचनी होगी",
        "val_needs_confirmation": "पुष्टि जरूरी",
        "val_not_found": "नहीं मिला",
        "export_pdf_primary": "सारांश PDF डाउनलोड करें",
        "other_dates_kicker": "नोटिस की अन्य तारीख़ें",
        "export_locked_reason": "ऊपर पुष्टि बॉक्स पर टिक करने तक डाउनलोड लॉक है।",
        "calendar_extra_confirm": "मैं समझता/समझती हूँ कि यह गणना की गई या पुरानी तारीख़ है और फिर भी कैलेंडर रिमाइंडर चाहता/चाहती हूँ।",
        "calendar_locked_reason": "गणना की गई या पुरानी तारीख़ के लिए अतिरिक्त पुष्टि जरूरी है।",
        "field_table_kicker": "फ़ील्ड सत्यापन स्थिति (VERIFICATION STATUS)",
        "col_field": "निकाला गया फ़ील्ड",
        "col_value": "मान (Value)",
        "col_status": "सत्यापन स्थिति",
        "doc_type_row_label": "दस्तावेज़ का प्रकार",
        "amount_row_label": "रकम",
        "historical_action_guidance": (
            "**पुरानी तारीख़ के लिए सलाह:** सबसे पहले GST पोर्टल पर जांचें कि यह रिटर्न पहले ही दाखिल हो चुका है या नहीं। "
            "यदि यह अभी भी लंबित है, तो किसी अकाउंटेंट से संपर्क करें।"
        ),
        "pdf_verified_note": "निकाले गए टेक्स्ट से सत्यापित",
        "pdf_unverified_note": "असत्यापित — कृपया मूल नोटिस से मिलाएं",
    },
}


def _inject_editorial_theme() -> None:
    """Apply clean matte charcoal editorial styling with two-panel workspace hierarchy."""
    st.markdown(
        """
        <style>
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600&display=swap');

        html, body, [class*="css"] {
            font-family: 'Inter', 'Noto Sans Devanagari', -apple-system, BlinkMacSystemFont, sans-serif;
        }

        header[data-testid="stHeader"] {
            background: transparent;
        }

        .stApp {
            background-color: #121214;
            background-image:
                radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.035) 0%, transparent 58%),
                linear-gradient(180deg, #101012 0%, #141416 100%);
            color: #f4f4f5;
        }

        .block-container {
            max-width: 1520px;
            width: 100%;
            padding-top: 1.35rem;
            padding-left: 2rem;
            padding-right: 2rem;
            padding-bottom: 3.5rem;
        }

        .ns-brand-row {
            display: flex;
            align-items: center;
            gap: 0.65rem;
        }

        .ns-brand-icon {
            width: 26px;
            height: 26px;
            border-radius: 50%;
            background: #1f1f23;
            border: 1px solid rgba(255, 255, 255, 0.16);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 0.78rem;
            color: #e4e4e7;
        }

        .ns-brand-name {
            font-size: 0.96rem;
            font-weight: 600;
            color: #f4f4f5;
        }

        .ns-brand-tag {
            font-size: 0.75rem;
            color: #8e8e98;
            padding: 0.14rem 0.52rem;
            border-radius: 999px;
            background: #1b1b1f;
            border: 1px solid rgba(255, 255, 255, 0.10);
        }

        .ns-header-divider {
            height: 1px;
            background: rgba(255, 255, 255, 0.08);
            margin: 0.45rem 0 1.5rem 0;
        }

        div[data-testid="stRadio"] > div {
            justify-content: flex-end;
        }

        div[data-testid="stRadio"] label p {
            font-size: 0.84rem !important;
            color: #d4d4d8 !important;
        }

        .ns-eyebrow {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.75rem;
            margin: 0.6rem auto 0.85rem auto;
            font-size: 0.76rem;
            color: #a1a1aa;
            text-align: center;
        }

        .ns-eyebrow-line {
            width: 34px;
            height: 1px;
            background: rgba(255, 255, 255, 0.18);
        }

        .ns-eyebrow strong {
            color: #f4f4f5;
            font-weight: 500;
        }

        .ns-eyebrow-sep {
            color: rgba(255, 255, 255, 0.25);
        }

        .ns-hero {
            text-align: center;
            margin-bottom: 1.75rem;
        }

        .ns-hero-title {
            font-size: clamp(2.2rem, 5vw, 3.45rem);
            line-height: 1.1;
            letter-spacing: -0.025em;
            margin: 0 0 0.8rem 0;
        }

        .ns-hero-sans {
            font-family: 'Inter', 'Noto Sans Devanagari', sans-serif;
            font-weight: 500;
            color: #ffffff;
        }

        .ns-hero-serif {
            font-family: 'Instrument Serif', Georgia, 'Noto Sans Devanagari', serif;
            font-weight: 400;
            color: #a1a1aa;
            letter-spacing: -0.01em;
        }

        .ns-hero-sub {
            font-size: 0.96rem;
            line-height: 1.5;
            color: #8e8e98;
            max-width: 520px;
            margin: 0 auto;
        }

        .ns-command-pill {
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.24rem 0.6rem;
            border-radius: 6px;
            background: #232328;
            border: 1px solid rgba(255, 255, 255, 0.10);
            color: #d4d4d8;
            font-size: 0.76rem;
            font-weight: 500;
        }

        .ns-card-bottom {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            padding-top: 0.25rem;
            font-size: 0.77rem;
            color: #8e8e98;
            flex-wrap: wrap;
        }

        .ns-safety-caption {
            text-align: center;
            max-width: 520px;
            margin: 1rem auto 1.4rem auto;
            font-size: 0.79rem;
            line-height: 1.5;
            color: #8e8e98;
        }

        .ns-safety-caption strong {
            color: #e4e4e7;
            font-weight: 500;
        }

        /* Typography & visual hierarchy inside the two-panel analyzer */
        .ns-kicker {
            font-size: 0.71rem;
            font-weight: 600;
            letter-spacing: 0.09em;
            text-transform: uppercase;
            color: #71717a;
            margin-bottom: 0.45rem;
        }

        .ns-panel-title {
            font-size: 1.32rem;
            font-weight: 600;
            color: #ffffff;
            line-height: 1.25;
            margin: 0.1rem 0 0.55rem 0;
        }

        .ns-status-row {
            display: flex;
            align-items: center;
            gap: 0.6rem;
            flex-wrap: wrap;
            margin-bottom: 0.85rem;
        }

        .ns-pill-ready {
            font-size: 0.70rem;
            font-weight: 600;
            letter-spacing: 0.05em;
            color: #e4e4e7;
            background: #27272c;
            border: 1px solid rgba(255, 255, 255, 0.14);
            border-radius: 999px;
            padding: 0.16rem 0.6rem;
        }

        .ns-pill-ok {
            font-size: 0.70rem;
            font-weight: 600;
            letter-spacing: 0.05em;
            color: #4ade80;
            background: rgba(74, 222, 128, 0.12);
            border: 1px solid rgba(74, 222, 128, 0.30);
            border-radius: 999px;
            padding: 0.16rem 0.6rem;
        }

        .ns-pill-warn {
            font-size: 0.70rem;
            font-weight: 600;
            letter-spacing: 0.05em;
            color: #fbbf24;
            background: rgba(251, 191, 36, 0.12);
            border: 1px solid rgba(251, 191, 36, 0.30);
            border-radius: 999px;
            padding: 0.16rem 0.6rem;
        }

        .ns-meta-grid {
            display: flex;
            flex-direction: column;
            gap: 0.55rem;
            margin-top: 0.25rem;
        }

        .ns-meta-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 0.75rem;
            font-size: 0.83rem;
            padding-bottom: 0.45rem;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        }

        .ns-meta-row:last-child {
            border-bottom: none;
            padding-bottom: 0;
        }

        .ns-meta-label {
            color: #71717a;
        }

        .ns-meta-val {
            color: #e4e4e7;
            font-weight: 500;
            text-align: right;
        }

        .ns-pdf-preview {
            background: #1d1d21;
            border: 1px solid rgba(255, 255, 255, 0.10);
            border-radius: 10px;
            padding: 1.1rem 1rem;
            text-align: center;
            margin-bottom: 0.85rem;
        }

        .ns-pdf-name {
            font-size: 0.88rem;
            font-weight: 500;
            color: #f4f4f5;
            margin-top: 0.4rem;
            word-break: break-word;
        }

        .ns-pdf-sub {
            font-size: 0.76rem;
            color: #8e8e98;
            margin-top: 0.2rem;
        }

        .ns-summary-text {
            font-size: 0.96rem;
            line-height: 1.6;
            color: #e4e4e7;
            margin: 0;
            padding-bottom: 0.45rem;
        }

        .ns-checklist {
            display: flex;
            flex-direction: column;
            gap: 0.55rem;
            margin-top: 0.25rem;
            padding-bottom: 0.45rem;
        }

        .ns-step-row {
            display: flex;
            align-items: flex-start;
            gap: 0.7rem;
            padding: 0.55rem 0.75rem;
            background: #1d1d21;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
        }

        .ns-step-num {
            min-width: 22px;
            height: 22px;
            border-radius: 6px;
            background: #27272c;
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #f4f4f5;
            font-size: 0.74rem;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin-top: 1px;
        }

        .ns-step-text {
            font-size: 0.89rem;
            line-height: 1.45;
            color: #e4e4e7;
        }

        .ns-info-row {
            padding: 0.65rem 0.75rem;
            background: #1d1d21;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
            margin-bottom: 0.55rem;
        }

        .ns-info-row:last-child {
            margin-bottom: 0;
        }

        .ns-info-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
        }

        .ns-info-label {
            font-size: 0.80rem;
            color: #a1a1aa;
            font-weight: 500;
        }

        .ns-info-val {
            font-size: 0.98rem;
            font-weight: 600;
            color: #ffffff;
        }

        .ns-info-line {
            font-size: 0.75rem;
            color: #71717a;
            margin-top: 0.3rem;
            line-height: 1.35;
        }

        .ns-badge-ok {
            display: inline-block;
            font-size: 0.71rem;
            font-weight: 500;
            color: #4ade80;
            margin-top: 0.3rem;
        }

        .ns-badge-warn {
            display: inline-block;
            font-size: 0.71rem;
            font-weight: 500;
            color: #fbbf24;
            margin-top: 0.3rem;
        }

        .ns-overall-bar {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
            gap: 0.65rem;
            padding: 0.75rem 0.9rem;
            border-radius: 12px;
            background: #18181b;
            border: 1px solid rgba(255, 255, 255, 0.11);
            margin-bottom: 1.1rem;
        }

        .ns-status-cell {
            background: #1d1d21;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
            padding: 0.55rem 0.75rem;
        }

        .ns-status-cell-alert {
            background: rgba(251, 191, 36, 0.09);
            border: 1px solid rgba(251, 191, 36, 0.45);
            border-radius: 8px;
            padding: 0.55rem 0.75rem;
        }

        .ns-status-cell-ok {
            background: rgba(74, 222, 128, 0.06);
            border: 1px solid rgba(74, 222, 128, 0.24);
            border-radius: 8px;
            padding: 0.55rem 0.75rem;
        }

        .ns-status-cell-muted {
            background: #18181c;
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 8px;
            padding: 0.55rem 0.75rem;
        }

        .ns-status-lbl {
            font-size: 0.72rem;
            color: #8e8e98;
            margin-bottom: 0.22rem;
        }

        .ns-status-val-ok {
            font-size: 0.85rem;
            font-weight: 600;
            color: #4ade80;
        }

        .ns-status-val-warn {
            font-size: 0.85rem;
            font-weight: 600;
            color: #fbbf24;
        }

        .ns-status-val-muted {
            font-size: 0.85rem;
            font-weight: 600;
            color: #d4d4d8;
        }

        .ns-preview-spacer {
            height: 0.65rem;
        }

        .ns-overall-left {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            flex-wrap: wrap;
        }

        .ns-overall-desc {
            font-size: 0.83rem;
            color: #a1a1aa;
        }

        .ns-pill-err {
            font-size: 0.72rem;
            font-weight: 600;
            letter-spacing: 0.04em;
            color: #f87171;
            background: rgba(248, 113, 113, 0.12);
            border: 1px solid rgba(248, 113, 113, 0.32);
            border-radius: 999px;
            padding: 0.18rem 0.65rem;
        }

        .ns-deadline-cell {
            background: #1d1d21;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
            padding: 0.75rem 0.85rem;
        }

        .ns-deadline-lbl {
            font-size: 0.75rem;
            color: #a1a1aa;
            margin-bottom: 0.25rem;
        }

        .ns-deadline-val {
            font-size: 1.05rem;
            font-weight: 600;
            color: #ffffff;
        }

        .ns-preview-scroll {
            overflow-x: auto;
            border-radius: 8px;
            background: #121214;
            padding: 0.35rem;
        }

        .ns-empty-note {
            font-size: 0.86rem;
            color: #8e8e98;
            padding: 0.4rem 0;
        }

        section[data-testid="stFileUploaderDropzone"] {
            background: #1d1d21 !important;
            border: 1px dashed rgba(255, 255, 255, 0.18) !important;
            border-radius: 10px !important;
        }

        div[data-testid="stVerticalBlockBorderWrapper"] {
            background: #18181b;
            border: 1px solid rgba(255, 255, 255, 0.11) !important;
            border-radius: 12px !important;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
            padding-bottom: 0.35rem;
        }

        div[data-testid="stButton"] > button[kind="primary"],
        div[data-testid="stDownloadButton"] > button[kind="primary"] {
            background-color: #f4f4f5 !important;
            color: #121214 !important;
            border: 1px solid rgba(255, 255, 255, 0.9) !important;
            border-radius: 8px !important;
            font-weight: 600 !important;
            padding: 0.48rem 1.2rem !important;
        }

        div[data-testid="stButton"] > button[kind="primary"]:hover:not(:disabled),
        div[data-testid="stDownloadButton"] > button[kind="primary"]:hover:not(:disabled) {
            background-color: #d4d4d8 !important;
            color: #121214 !important;
        }

        div[data-testid="stButton"] > button:disabled,
        div[data-testid="stDownloadButton"] > button:disabled {
            background-color: #202024 !important;
            color: #71717a !important;
            border: 1px solid rgba(255, 255, 255, 0.12) !important;
            opacity: 0.5 !important;
            cursor: not-allowed !important;
        }

        div[data-testid="stDownloadButton"] > button[kind="primary"]:disabled {
            background-color: #27272e !important;
            color: #a1a1aa !important;
            border: 1px dashed rgba(255, 255, 255, 0.36) !important;
            opacity: 0.8 !important;
        }

        /* Mobile responsiveness for shop owners on phones */
        @media (max-width: 768px) {
            .block-container {
                padding-left: 0.85rem !important;
                padding-right: 0.85rem !important;
                padding-top: 0.75rem !important;
            }
            div[data-testid="stRadio"] > div {
                justify-content: flex-start !important;
            }
            div[data-testid="stButton"] > button,
            div[data-testid="stDownloadButton"] > button {
                min-height: 44px !important;
            }
            .ns-panel-title {
                font-size: 1.15rem !important;
            }
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


def _html_block(markup: str) -> None:
    """Render HTML with leading indentation stripped so Markdown never turns it into a code block."""
    cleaned = "\n".join(line.strip() for line in markup.splitlines() if line.strip())
    st.markdown(cleaned, unsafe_allow_html=True)


def _render_hero(copy: dict[str, str]) -> None:
    """Render centered eyebrow and sans/serif hero headline."""
    _html_block(
        f"""
        <div class="ns-eyebrow">
            <span class="ns-eyebrow-line"></span>
            <span><strong>{html.escape(copy["eyebrow_left"])}</strong></span>
            <span class="ns-eyebrow-sep">|</span>
            <span>{html.escape(copy["eyebrow_right"])}</span>
            <span class="ns-eyebrow-line"></span>
        </div>

        <div class="ns-hero">
            <div class="ns-hero-title">
                <span class="ns-hero-sans">{html.escape(copy["hero_sans"])}</span>
                <span class="ns-hero-serif"> {html.escape(copy["hero_serif"])}</span>
            </div>
            <p class="ns-hero-sub">{html.escape(copy["hero_subtitle"])}</p>
        </div>
        """
    )


def format_file_size(size_bytes: int) -> str:
    """Format byte size into a human-readable KB or MB string."""
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


def _localized_validation_error(validation: ValidationResult, lang: str) -> str:
    """Return a friendly validation error message in the active UI language."""
    if lang == "Hindi" and validation.error_code in HINDI_VALIDATION_ERRORS:
        return HINDI_VALIDATION_ERRORS[validation.error_code]
    return validation.error_message or "Invalid file."


def _localized_llm_error(exc: LLMError, lang: str) -> str:
    """Return a friendly AI error message in the active UI language."""
    if lang == "Hindi" and exc.error_code in HINDI_LLM_ERRORS:
        return HINDI_LLM_ERRORS[exc.error_code]
    return str(exc)


def _display_value(value: str, copy: dict[str, str], empty_label: str | None = None) -> str:
    """Show localized 'Not found' or custom empty label when schema value is NOT_FOUND."""
    if value.strip().lower() == NOT_FOUND.lower():
        return empty_label or copy["not_found_display"]
    return value


def _render_info_rows(items: list[VerifiedItem], copy: dict[str, str], empty_label: str) -> None:
    """Render dates or amounts as uniform rows inside a card with subtle badges."""
    visible_items = [item for item in items if item.status != "not_found"]
    if not visible_items:
        st.markdown(
            f'<div class="ns-empty-note">{html.escape(empty_label)}</div>',
            unsafe_allow_html=True,
        )
        return

    rows_html: list[str] = []
    for item in visible_items:
        deadline_suffix = f" · {copy['deadline_tag']}" if item.is_deadline else ""
        label_str = html.escape(f"{item.label}{deadline_suffix}")
        val_str = html.escape(_display_value(item.value, copy, empty_label))
        line_str = html.escape(_display_value(item.source_line, copy))

        if item.status == "verified":
            badge_html = f'<div class="ns-badge-ok">✓ {html.escape(copy["verified_badge"])}</div>'
        elif item.status == "mismatch":
            badge_html = f'<div class="ns-badge-warn">⚠ {html.escape(copy["mismatch_badge"])}</div>'
        else:
            badge_html = ""

        rows_html.append(
            f"""
            <div class="ns-info-row">
                <div class="ns-info-head">
                    <span class="ns-info-label">{label_str}</span>
                    <span class="ns-info-val">{val_str}</span>
                </div>
                <div class="ns-info-line">{html.escape(copy["original_line"])}: {line_str}</div>
                {badge_html}
            </div>
            """
        )
    _html_block("".join(rows_html))


@st.cache_resource
def _get_daily_tracker(max_daily: int) -> DailyUsageTracker:
    """Shared in-memory daily request limiter to cap API costs."""
    return DailyUsageTracker(max_daily=max_daily)


@st.dialog("Document Preview", width="large")
def _show_fullscreen_preview(
    preview_bytes: bytes | None,
    page_text: str,
    title: str,
    zoom_percent: int,
) -> None:
    """Display the rotated/zoomed original document inside a large modal dialog."""
    st.caption(title)
    if preview_bytes is not None:
        st.image(preview_bytes, width=int(720 * zoom_percent / 100))
    elif page_text:
        st.text_area("Page text", value=page_text, height=480, disabled=True, label_visibility="collapsed")


def _get_preview_bytes(
    file_bytes: bytes,
    validation: ValidationResult,
    page_num: int,
    rotation_deg: int,
) -> bytes | None:
    """Return rotated PNG preview bytes for image or PDF page, cached per page in session."""
    if validation.file_type == "image":
        return transform_preview_image(file_bytes, rotation_deg=rotation_deg)

    pdf_cache = st.session_state.setdefault("pdf_page_cache", {})
    if page_num not in pdf_cache:
        pdf_cache[page_num] = render_pdf_page_image(file_bytes, page_number=page_num)
    page_png = pdf_cache[page_num]
    if page_png is None:
        return None
    return transform_preview_image(page_png, rotation_deg=rotation_deg)


def _render_overall_status_bar(
    overall_status: str,
    field_summary: FieldStatusSummary | None,
    copy: dict[str, str],
) -> None:
    """Render an informative field-by-field verification breakdown at the top."""
    if field_summary is None:
        status_map = {
            "extraction_issue": ("ns-status-val-warn", copy["overall_manual"], copy["overall_extraction_desc"]),
            "ready": ("ns-status-val-muted", copy["overall_ready"], copy["overall_ready_desc"]),
        }
        val_cls, title_txt, desc_txt = status_map.get(overall_status, status_map["ready"])
        _html_block(
            f"""
            <div class="ns-overall-bar">
                <div class="ns-status-cell">
                    <div class="ns-status-lbl">{html.escape(copy["status_extraction_lbl"])}</div>
                    <div class="{val_cls}">{html.escape(title_txt)}</div>
                </div>
                <div class="ns-status-cell" style="grid-column: span 3;">
                    <div class="ns-status-lbl">{html.escape(copy["details_heading"])}</div>
                    <div class="ns-overall-desc">{html.escape(desc_txt)}</div>
                </div>
            </div>
            """
        )
        return

    ext_cell_cls = "ns-status-cell-ok" if field_summary.extraction_status == "verified" else "ns-status-cell-alert"
    ext_cls = "ns-status-val-ok" if field_summary.extraction_status == "verified" else "ns-status-val-warn"
    ext_txt = f"✓ {copy['val_verified']}" if field_summary.extraction_status == "verified" else f"⚠ {copy['val_partial_verification']}"

    doc_cell_cls = "ns-status-cell-ok" if field_summary.document_classification == "extracted" else "ns-status-cell-muted"
    doc_cls = "ns-status-val-ok" if field_summary.document_classification == "extracted" else "ns-status-val-muted"
    doc_txt = f"✓ {copy['val_extracted']}" if field_summary.document_classification == "extracted" else f"— {copy['val_not_found']}"

    nd_map = {
        "matched": ("ns-status-cell-ok", "ns-status-val-ok", f"✓ {copy['val_text_matched']}"),
        "needs_check": ("ns-status-cell-alert", "ns-status-val-warn", f"⚠ {copy['val_needs_check']}"),
        "not_found": ("ns-status-cell-muted", "ns-status-val-muted", f"— {copy['val_not_found']}"),
    }
    nd_cell_cls, nd_cls, nd_txt = nd_map[field_summary.notice_date]

    dl_map = {
        "matched": ("ns-status-cell-ok", "ns-status-val-ok", f"✓ {copy['val_text_matched']}"),
        "needs_confirmation": ("ns-status-cell-alert", "ns-status-val-warn", f"⚠ {copy['val_needs_confirmation']}"),
        "not_found": ("ns-status-cell-muted", "ns-status-val-muted", f"— {copy['val_not_found']}"),
    }
    dl_cell_cls, dl_cls, dl_txt = dl_map[field_summary.response_deadline]

    amt_map = {
        "matched": ("ns-status-cell-ok", "ns-status-val-ok", f"✓ {copy['val_text_matched']}"),
        "needs_check": ("ns-status-cell-alert", "ns-status-val-warn", f"⚠ {copy['val_needs_check']}"),
        "not_found": ("ns-status-cell-muted", "ns-status-val-muted", f"— {copy['val_not_found']}"),
    }
    amt_cell_cls, amt_cls, amt_txt = amt_map[field_summary.amount]

    _html_block(
        f"""
        <div class="ns-overall-bar">
            <div class="{ext_cell_cls}">
                <div class="ns-status-lbl">{html.escape(copy["status_extraction_lbl"])}</div>
                <div class="{ext_cls}">{html.escape(ext_txt)}</div>
            </div>
            <div class="{doc_cell_cls}">
                <div class="ns-status-lbl">{html.escape(copy["status_doc_cls_lbl"])}</div>
                <div class="{doc_cls}">{html.escape(doc_txt)}</div>
            </div>
            <div class="{nd_cell_cls}">
                <div class="ns-status-lbl">{html.escape(copy["status_notice_date_lbl"])}</div>
                <div class="{nd_cls}">{html.escape(nd_txt)}</div>
            </div>
            <div class="{dl_cell_cls}">
                <div class="ns-status-lbl">{html.escape(copy["status_deadline_lbl"])}</div>
                <div class="{dl_cls}">{html.escape(dl_txt)}</div>
            </div>
            <div class="{amt_cell_cls}">
                <div class="ns-status-lbl">{html.escape(copy["status_amount_lbl"])}</div>
                <div class="{amt_cls}">{html.escape(amt_txt)}</div>
            </div>
        </div>
        """
    )


def _render_left_panel(
    filename: str,
    file_bytes: bytes,
    validation: ValidationResult,
    extraction,
    quality: ImageQualityResult | None,
    mask_result: MaskingResult,
    session_used: int,
    max_session: int,
    explanation: NoticeExplanation | None,
    report: VerificationReport | None,
    overall_status: str,
    lang: str,
    copy: dict[str, str],
) -> bool:
    """Render the 35% left panel: document header, interactive preview, CTA, and details."""
    size_label = format_file_size(validation.size_bytes)
    has_local_text = bool(extraction.text.strip())

    doc_title = _display_value(explanation.document_type, copy) if explanation is not None else copy["doc_ready_title"]
    if overall_status == "verified":
        status_html = f'<span class="ns-pill-ok">✓ {html.escape(copy["overall_verified"])}</span>'
    elif overall_status == "manual_review":
        status_html = f'<span class="ns-pill-warn">⚠ {html.escape(copy["overall_manual"])}</span>'
    elif overall_status == "extraction_issue":
        status_html = f'<span class="ns-pill-err">! {html.escape(copy["overall_extraction"])}</span>'
    else:
        status_html = f'<span class="ns-pill-ready">{html.escape(copy["status_ready"])}</span>'

    zoom_levels = [75, 100, 125, 150, 200]
    zoom_pct = int(st.session_state.get("preview_zoom", 100))
    rotation_deg = int(st.session_state.get("preview_rotation", 0))
    curr_page = int(st.session_state.get("preview_page", 1))
    total_pages = max(1, validation.page_count)
    curr_page = min(max(1, curr_page), total_pages)

    with st.container(border=True):
        _html_block(
            f"""
            <div class="ns-kicker">{html.escape(filename)}</div>
            <div class="ns-panel-title">{html.escape(doc_title)}</div>
            <div class="ns-status-row">{status_html}</div>
            """
        )

        # Preview toolbar: 2 clean rows so labels never truncate on desktop or mobile
        c_zm, c_zp = st.columns(2, gap="small")
        with c_zm:
            if st.button(f"➖ {copy['zoom_out_btn']}", key="btn_zoom_out", width="stretch"):
                idx = zoom_levels.index(zoom_pct) if zoom_pct in zoom_levels else 1
                st.session_state["preview_zoom"] = zoom_levels[max(0, idx - 1)]
                st.rerun()
        with c_zp:
            if st.button(f"➕ {copy['zoom_in_btn']}", key="btn_zoom_in", width="stretch"):
                idx = zoom_levels.index(zoom_pct) if zoom_pct in zoom_levels else 1
                st.session_state["preview_zoom"] = zoom_levels[min(len(zoom_levels) - 1, idx + 1)]
                st.rerun()

        c_rot, c_fs = st.columns(2, gap="small")
        with c_rot:
            if st.button(f"↻ {copy['rotate_btn']}", key="btn_rotate", width="stretch"):
                st.session_state["preview_rotation"] = (rotation_deg + 90) % 360
                st.rerun()
        with c_fs:
            fs_clicked = st.button(f"⛶ {copy['fullscreen_btn']}", key="btn_fullscreen", width="stretch")

        st.caption(
            f"📄 {filename}  ·  {copy['page_of'].format(curr=curr_page, total=total_pages)}  ·  "
            f"{copy['zoom_label']}: {zoom_pct}% · {rotation_deg}°"
        )

        # PDF page navigation when PDF has pages
        if validation.file_type == "pdf":
            p_prev, p_lbl, p_next = st.columns([1, 1.6, 1], gap="small")
            with p_prev:
                if st.button("◀", key="btn_prev_page", disabled=(curr_page <= 1), width="stretch"):
                    st.session_state["preview_page"] = curr_page - 1
                    st.rerun()
            with p_lbl:
                st.caption(copy["page_of"].format(curr=curr_page, total=total_pages))
            with p_next:
                if st.button("▶", key="btn_next_page", disabled=(curr_page >= total_pages), width="stretch"):
                    st.session_state["preview_page"] = curr_page + 1
                    st.rerun()

        st.markdown('<div class="ns-preview-spacer"></div>', unsafe_allow_html=True)

        preview_bytes = _get_preview_bytes(file_bytes, validation, curr_page, rotation_deg)
        page_text = (
            mask_sensitive_data(extraction.page_texts[curr_page - 1]).masked_text
            if (validation.file_type == "pdf" and curr_page - 1 < len(extraction.page_texts))
            else ""
        )

        if fs_clicked:
            _show_fullscreen_preview(preview_bytes, page_text, f"{filename} ({zoom_pct}%)", zoom_pct)

        if preview_bytes is not None:
            if zoom_pct == 100:
                st.image(preview_bytes, width="stretch")
            else:
                st.image(preview_bytes, width=int(460 * zoom_pct / 100))
        else:
            page_word = copy["page_singular"] if validation.page_count == 1 else copy["page_plural"]
            _html_block(
                f"""
                <div class="ns-pdf-preview">
                    <div style="font-size:1.5rem;">📄</div>
                    <div class="ns-pdf-name">{html.escape(filename)}</div>
                    <div class="ns-pdf-sub">PDF · {copy['page_of'].format(curr=curr_page, total=total_pages)} ({validation.page_count} {html.escape(page_word)}) · {html.escape(size_label)}</div>
                </div>
                """
            )
            if page_text:
                st.text_area("Page preview", value=page_text, height=160, disabled=True, label_visibility="collapsed")

        if validation.file_type == "image" and quality is not None and not quality.is_ok:
            if quality.is_too_dark and quality.is_blurry:
                st.warning(copy["quality_both"])
            elif quality.is_too_dark:
                st.warning(copy["quality_too_dark"])
            elif quality.is_blurry:
                st.warning(copy["quality_blurry"])

        consent_ok = st.checkbox(copy["consent_label"], key="ai_consent_ok")
        btn_label = copy["re_explain_btn"] if explanation is not None else copy["explain_btn"]
        explain_clicked = st.button(btn_label, type="primary", disabled=not consent_ok, width="stretch")
        if not consent_ok:
            st.caption(copy["consent_hint"])

    with st.container(border=True):
        format_val = (
            f"PDF ({validation.page_count} {copy['page_singular'] if validation.page_count == 1 else copy['page_plural']})"
            if validation.file_type == "pdf"
            else "Image (JPG / PNG)"
        )
        check_val = copy["check_ready"] if has_local_text else copy["check_unavailable"]
        _html_block(
            f"""
            <div class="ns-kicker">{html.escape(copy["details_heading"])}</div>
            <div class="ns-meta-grid">
                <div class="ns-meta-row">
                    <span class="ns-meta-label">{html.escape(copy["detail_format"])}</span>
                    <span class="ns-meta-val">{html.escape(format_val)}</span>
                </div>
                <div class="ns-meta-row">
                    <span class="ns-meta-label">{html.escape(copy["detail_size"])}</span>
                    <span class="ns-meta-val">{html.escape(size_label)}</span>
                </div>
                <div class="ns-meta-row">
                    <span class="ns-meta-label">{html.escape(copy["detail_check"])}</span>
                    <span class="ns-meta-val">{html.escape(check_val)}</span>
                </div>
                <div class="ns-meta-row">
                    <span class="ns-meta-label">{html.escape(copy["detail_privacy"])}</span>
                    <span class="ns-meta-val">{html.escape(copy["detail_privacy_val"])}</span>
                </div>
                <div class="ns-meta-row">
                    <span class="ns-meta-label">{html.escape(copy["detail_usage"])}</span>
                    <span class="ns-meta-val">{session_used} / {max_session}</span>
                </div>
            </div>
            """
        )

    if mask_result.detected_types:
        st.warning(copy["pii_warning"].format(types=", ".join(mask_result.detected_types)))

    expand_ocr_details = (not has_local_text) or (report is not None and report.has_mismatches)
    with st.expander(copy["details_expander"], expanded=expand_ocr_details):
        method_label = METHOD_LABELS[lang].get(extraction.method, extraction.method)
        lang_note = f" | {copy['ocr_lang_label']}: `{extraction.ocr_lang_used}`" if extraction.ocr_lang_used else ""
        st.caption(f"{copy['extraction_method_label']}: {method_label}{lang_note}")
        for warning_msg in extraction.warnings:
            st.caption(f"• {warning_msg}")
        if mask_result.masked_text:
            st.text_area(
                "Extracted text",
                value=mask_result.masked_text,
                height=160,
                disabled=True,
                label_visibility="collapsed",
            )
        else:
            st.caption(copy["no_text_note"])

    return explain_clicked


def _render_right_panel(
    explanation: NoticeExplanation | None,
    report: VerificationReport | None,
    extracted_text: str,
    overall_status: str,
    copy: dict[str, str],
) -> None:
    """Render the 65% right panel: Summary, Numbered Checklist, 3-part Deadline, 2-col Dates/Amounts, and Export Toolbar."""
    if explanation is None or report is None:
        with st.container(border=True):
            st.markdown(f'<div class="ns-kicker">{html.escape(copy["awaiting_title"])}</div>', unsafe_allow_html=True)
            st.write(copy["awaiting_body"])
        return

    if not explanation.is_supported_document:
        st.error(f"**{copy['unsupported_title']}:** {copy['unsupported_body']}")
        with st.container(border=True):
            st.markdown(f'<div class="ns-kicker">{html.escape(copy["summary_kicker"])}</div>', unsafe_allow_html=True)
            st.write(_display_value(explanation.summary, copy))
        return

    if report.has_mismatches:
        st.warning(copy["mismatch_banner"])

    # Compute deadline upfront so historical guidance and checklist can adapt cleanly
    suggestion = suggest_deadline(
        dates=report.dates,
        summary=explanation.summary,
        action_steps=explanation.action_steps,
        extracted_text=extracted_text,
    )

    # 1. Short Summary card (mask any GSTIN/PAN/Aadhaar/Account before rendering)
    with st.container(border=True):
        summary_text = mask_sensitive_data(_display_value(explanation.summary, copy)).masked_text
        _html_block(
            f"""
            <div class="ns-kicker">{html.escape(copy["summary_kicker"])}</div>
            <p class="ns-summary-text">{html.escape(summary_text)}</p>
            """
        )

    # 2. Numbered Action Checklist card (with historical-deadline guidance when passed)
    with st.container(border=True):
        st.markdown(f'<div class="ns-kicker">{html.escape(copy["actions_kicker"])}</div>', unsafe_allow_html=True)
        if suggestion.is_past:
            st.info(copy["historical_action_guidance"])
        if explanation.action_steps:
            safe_steps = [mask_sensitive_data(step).masked_text for step in explanation.action_steps]
            steps_html = "".join(
                f"""
                <div class="ns-step-row">
                    <span class="ns-step-num">{idx}</span>
                    <span class="ns-step-text">{html.escape(step)}</span>
                </div>
                """
                for idx, step in enumerate(safe_steps, start=1)
            )
            _html_block(f'<div class="ns-checklist">{steps_html}</div>')
        else:
            st.markdown(
                f'<div class="ns-empty-note">{html.escape(copy["not_found_display"])}</div>',
                unsafe_allow_html=True,
            )

    # 3. Dedicated 3-part Deadline Breakdown card
    notice_item = extract_notice_date_item(report.dates)
    notice_date_str = notice_item.value if notice_item else copy["not_found_display"]
    response_period_str = (
        copy["days_unit"].format(days=suggestion.days_window)
        if suggestion.days_window is not None
        else copy["not_specified"]
    )

    if suggestion.source == "calculated_from_notice_date" and suggestion.suggested_date is not None:
        calc_title = copy["calculated_date_label"]
        calc_val = suggestion.suggested_date.strftime("%d/%m/%Y")
        badge_parts = [f'<div class="ns-badge-warn">⚠ {html.escape(copy["calc_confirm_tag"])}</div>']
        if suggestion.is_past:
            badge_parts.append(
                f'<div class="ns-badge-warn" style="color:#f87171;">⚠ {html.escape(copy["deadline_passed_tag"])}</div>'
            )
        calc_badge = "".join(badge_parts)
        default_date = suggestion.suggested_date
    elif suggestion.source == "explicit" and suggestion.suggested_date is not None:
        calc_title = copy["explicit_due_label"]
        calc_val = suggestion.suggested_date.strftime("%d/%m/%Y")
        if suggestion.is_past:
            calc_badge = f'<div class="ns-badge-warn" style="color:#f87171;">⚠ {html.escape(copy["deadline_passed_tag"])}</div>'
        else:
            calc_badge = f'<div class="ns-badge-ok">✓ {html.escape(copy["verified_badge"])}</div>'
        default_date = suggestion.suggested_date
    elif suggestion.source == "relative_no_start_date":
        calc_title = copy["calculated_date_label"]
        calc_val = copy["not_specified"]
        calc_badge = f'<div class="ns-badge-warn">⚠ {html.escape(copy["calc_confirm_tag"])}</div>'
        default_date = date.today()
    else:
        calc_title = copy["calculated_date_label"]
        calc_val = copy["not_specified"]
        calc_badge = ""
        default_date = date.today()

    with st.container(border=True):
        st.markdown(f'<div class="ns-kicker">{html.escape(copy["deadline_kicker"])}</div>', unsafe_allow_html=True)
        d_col1, d_col2, d_col3 = st.columns(3, gap="small")
        with d_col1:
            notice_proof = ""
            notice_badge = ""
            if notice_item is not None:
                notice_proof = f'<div class="ns-info-line">{html.escape(copy["original_line"])}: {html.escape(notice_item.source_line)}</div>'
                if notice_item.status == "verified":
                    notice_badge = f'<div class="ns-badge-ok">✓ {html.escape(copy["verified_badge"])}</div>'
                elif notice_item.status == "mismatch":
                    notice_badge = f'<div class="ns-badge-warn">⚠ {html.escape(copy["mismatch_badge"])}</div>'
            _html_block(
                f"""
                <div class="ns-deadline-cell">
                    <div class="ns-deadline-lbl">{html.escape(copy["notice_date_label"])}</div>
                    <div class="ns-deadline-val">{html.escape(notice_date_str)}</div>
                    {notice_proof}
                    {notice_badge}
                </div>
                """
            )
        with d_col2:
            _html_block(
                f"""
                <div class="ns-deadline-cell">
                    <div class="ns-deadline-lbl">{html.escape(copy["response_period_label"])}</div>
                    <div class="ns-deadline-val">{html.escape(response_period_str)}</div>
                </div>
                """
            )
        with d_col3:
            _html_block(
                f"""
                <div class="ns-deadline-cell">
                    <div class="ns-deadline-lbl">{html.escape(calc_title)}</div>
                    <div class="ns-deadline-val">{html.escape(calc_val)}</div>
                    {calc_badge}
                </div>
                """
            )

        # Show any other distinct dates (never duplicating notice_item) inside the single Deadline card
        other_dates = [d for d in report.dates if d is not notice_item and d.status != "not_found"]
        if other_dates:
            st.markdown(f'<div class="ns-kicker" style="margin-top:0.75rem;">{html.escape(copy["other_dates_kicker"])}</div>', unsafe_allow_html=True)
            _render_info_rows(other_dates, copy, empty_label=copy["not_found_display"])

        if suggestion.source == "calculated_from_notice_date" and suggestion.base_date is not None:
            st.caption(
                copy["calc_assumption_note"].format(
                    days=suggestion.days_window,
                    base_str=suggestion.base_date.strftime("%d/%m/%Y"),
                )
            )
        if suggestion.is_past and suggestion.suggested_date is not None:
            st.warning(
                copy["deadline_passed_banner"].format(
                    date_str=suggestion.suggested_date.strftime("%d/%m/%Y"),
                )
            )

    # 4. Field Verification Status table (honest verification statuses, never uncalibrated % scores)
    with st.container(border=True):
        st.markdown(f'<div class="ns-kicker">{html.escape(copy["field_table_kicker"])}</div>', unsafe_allow_html=True)
        visible_amounts = [a for a in report.amounts if a.status != "not_found"]
        amount_display = ", ".join(f"{a.label}: {a.value}" for a in visible_amounts) if visible_amounts else copy["amount_not_specified"]
        amount_status_label = (
            f"✓ {copy['val_text_matched']}"
            if (visible_amounts and all(a.status == "verified" for a in visible_amounts))
            else (f"⚠ {copy['val_needs_check']}" if visible_amounts else f"— {copy['val_not_found']}")
        )
        notice_status_label = (
            f"✓ {copy['val_text_matched']}"
            if (notice_item and notice_item.status == "verified")
            else (f"⚠ {copy['val_needs_check']}" if notice_item else f"— {copy['val_not_found']}")
        )
        deadline_status_label = (
            f"✓ {copy['val_text_matched']}"
            if (suggestion.source == "explicit" and any(d.is_deadline and d.status == "verified" for d in report.dates))
            else (
                f"⚠ {copy['val_needs_confirmation']}"
                if suggestion.source in {"calculated_from_notice_date", "relative_no_start_date", "explicit"}
                else f"— {copy['val_not_found']}"
            )
        )
        st.table(
            [
                {
                    copy["col_field"]: copy["doc_type_row_label"],
                    copy["col_value"]: _display_value(explanation.document_type, copy),
                    copy["col_status"]: f"✓ {copy['val_extracted']}",
                },
                {
                    copy["col_field"]: copy["notice_date_label"],
                    copy["col_value"]: notice_date_str,
                    copy["col_status"]: notice_status_label,
                },
                {
                    copy["col_field"]: copy["status_deadline_lbl"],
                    copy["col_value"]: calc_val if calc_val != copy["not_specified"] else response_period_str,
                    copy["col_status"]: deadline_status_label,
                },
                {
                    copy["col_field"]: copy["amount_row_label"],
                    copy["col_value"]: amount_display,
                    copy["col_status"]: amount_status_label,
                },
            ]
        )

    # 5. Amounts card (single clean card, no duplicate Key Dates section)
    with st.container(border=True):
        st.markdown(f'<div class="ns-kicker">{html.escape(copy["amounts_kicker"])}</div>', unsafe_allow_html=True)
        _render_info_rows(report.amounts, copy, empty_label=copy["amount_not_specified"])

    # 5. Export & Reminder Toolbar Card
    overall_label_map = {
        "verified": copy["overall_verified"],
        "manual_review": copy["overall_manual"],
        "extraction_issue": copy["overall_extraction"],
    }
    overall_label = overall_label_map.get(overall_status, copy["overall_manual"])
    plain_report = build_plain_summary_report(
        document_type=explanation.document_type,
        verification_label=overall_label,
        summary=explanation.summary,
        action_steps=explanation.action_steps,
        notice_date_text=notice_date_str,
        response_period_text=response_period_str,
        calculated_deadline_text=calc_val,
        amounts=report.amounts,
    )

    with st.container(border=True):
        st.markdown(f'<div class="ns-kicker">{html.escape(copy["export_kicker"])}</div>', unsafe_allow_html=True)

        default_title = (
            f"NoticeSaathi: {explanation.document_type}"
            if explanation.document_type != NOT_FOUND
            else "NoticeSaathi Summary"
        )

        # For a passed deadline: hide date picker, reminder title, and Calendar button
        if suggestion.is_past:
            selected_date = suggestion.suggested_date
            reminder_title = default_title
            confirmed = False
            calendar_extra_ok = False
        else:
            col_d, col_t = st.columns([1, 1.5])
            with col_d:
                selected_date = st.date_input(copy["reminder_date_label"], value=default_date)
            with col_t:
                reminder_title = st.text_input(copy["reminder_title_label"], value=default_title)

            confirmed = st.checkbox(copy["reminder_confirm"])
            needs_calendar_extra = suggestion.source in {"calculated_from_notice_date", "relative_no_start_date"}
            calendar_extra_ok = True
            if needs_calendar_extra:
                calendar_extra_ok = st.checkbox(copy["calendar_extra_confirm"], key="calendar_extra_confirm")

        is_fully_verified = overall_status == "verified" and (confirmed or suggestion.source == "explicit")
        pdf_verification_note = copy["pdf_verified_note"] if is_fully_verified else copy["pdf_unverified_note"]

        pdf_bytes = build_pdf_reminder(
            deadline_date=selected_date,
            title=reminder_title,
            document_type=explanation.document_type,
            summary=explanation.summary,
            action_steps=explanation.action_steps,
            dates=report.dates,
            amounts=report.amounts,
            verification_note=pdf_verification_note,
        )

        # Primary export CTA: PDF is always enabled (marks unverified when not verified/confirmed)
        pdf_date_suffix = selected_date.isoformat() if selected_date else "summary"
        st.download_button(
            label=f"⬇ {copy['export_pdf_primary']}",
            data=pdf_bytes,
            file_name=f"noticesaathi_summary_{pdf_date_suffix}.pdf",
            mime="application/pdf",
            type="primary",
            disabled=False,
            width="stretch",
        )
        if not is_fully_verified:
            st.caption(pdf_verification_note)

        # Secondary export actions: hide Calendar (.ics) completely when deadline is in the past
        if suggestion.is_past:
            e2, e4 = st.columns(2, gap="small")
            with e2:
                if st.button(copy["export_copy_btn"], key="btn_copy_summary", width="stretch"):
                    st.session_state["show_copy_box"] = not st.session_state.get("show_copy_box", False)
                    st.session_state["show_share_box"] = False
            with e4:
                if st.button(copy["export_share_btn"], key="btn_share_report", width="stretch"):
                    st.session_state["show_share_box"] = not st.session_state.get("show_share_box", False)
                    st.session_state["show_copy_box"] = False
        else:
            ics_content = build_ics_reminder(
                deadline_date=selected_date,
                title=reminder_title,
                description=explanation.summary,
            )
            e2, e3, e4 = st.columns(3, gap="small")
            with e2:
                if st.button(copy["export_copy_btn"], key="btn_copy_summary", width="stretch"):
                    st.session_state["show_copy_box"] = not st.session_state.get("show_copy_box", False)
                    st.session_state["show_share_box"] = False
            with e3:
                calendar_disabled = (not confirmed) or (not calendar_extra_ok)
                st.download_button(
                    label=copy["export_ics_btn"],
                    data=ics_content.encode("utf-8"),
                    file_name=f"noticesaathi_reminder_{selected_date.isoformat()}.ics",
                    mime="text/calendar",
                    type="secondary",
                    disabled=calendar_disabled,
                    width="stretch",
                )
            with e4:
                if st.button(copy["export_share_btn"], key="btn_share_report", width="stretch"):
                    st.session_state["show_share_box"] = not st.session_state.get("show_share_box", False)
                    st.session_state["show_copy_box"] = False

            if not confirmed:
                st.caption(copy["reminder_hint"])
            elif suggestion.source in {"calculated_from_notice_date", "relative_no_start_date"} and not calendar_extra_ok:
                st.caption(copy["calendar_locked_reason"])

        if st.session_state.get("show_copy_box"):
            st.code(plain_report, language=None)
        if st.session_state.get("show_share_box"):
            wa_url = f"https://wa.me/?text={quote(plain_report)}"
            mail_url = f"mailto:?subject={quote(reminder_title)}&body={quote(plain_report)}"
            st.markdown(f"[{copy['share_whatsapp']}]({wa_url}) · [{copy['share_email']}]({mail_url})")
            st.caption(copy["share_note"])

    # 6. Granular persistent feedback (stores only issue category + document type)
    with st.container(border=True):
        f_col1, f_col2, f_col3 = st.columns([2, 1, 1.15], vertical_alignment="center")
        with f_col1:
            st.caption(copy["feedback_question"])
        recorded_choice = st.session_state.get("feedback_given")
        if recorded_choice:
            with f_col2:
                st.caption(copy["feedback_thanks"].format(choice=recorded_choice))
        else:
            with f_col2:
                if st.button(f"👍 {copy['feedback_correct']}", key="btn_fb_correct", width="stretch"):
                    record_feedback("correct", explanation.document_type)
                    st.session_state["feedback_given"] = copy["feedback_correct"]
                    st.session_state.pop("feedback_issue_open", None)
                    st.rerun()
            with f_col3:
                if st.button(f"👎 {copy['feedback_issue_btn']}", key="btn_fb_issue_toggle", width="stretch"):
                    st.session_state["feedback_issue_open"] = not st.session_state.get("feedback_issue_open", False)
                    st.rerun()

            if st.session_state.get("feedback_issue_open"):
                st.caption(copy["feedback_issue_prompt"])
                issue_options = [
                    ("incorrect_summary", copy["fb_incorrect_summary"]),
                    ("wrong_date", copy["fb_wrong_date"]),
                    ("incorrect_action_steps", copy["fb_incorrect_action_steps"]),
                    ("missing_information", copy["fb_missing_information"]),
                ]
                i_cols = st.columns(2, gap="small")
                for idx, (code, label) in enumerate(issue_options):
                    with i_cols[idx % 2]:
                        if st.button(label, key=f"btn_fb_{code}", width="stretch"):
                            record_feedback(code, explanation.document_type)
                            st.session_state["feedback_given"] = label
                            st.session_state.pop("feedback_issue_open", None)
                            st.rerun()


def main() -> None:
    """Render the NoticeSaathi application."""
    st.set_page_config(
        page_title="NoticeSaathi",
        page_icon="📄",
        layout="wide",
    )
    _inject_editorial_theme()

    # Unified header row: brand on left, clearly visible language switch on right
    col_brand, col_lang = st.columns([1.6, 1.4], vertical_alignment="center")
    with col_lang:
        language_choice = st.radio(
            "Language / भाषा",
            options=["English", "Hindi (हिन्दी)"],
            horizontal=True,
        )
    lang = "Hindi" if language_choice.startswith("Hindi") else "English"
    copy = UI_COPY[lang]

    with col_brand:
        st.markdown(
            f"""
            <div class="ns-brand-row">
                <span class="ns-brand-icon">⌘</span>
                <span class="ns-brand-name">NoticeSaathi</span>
                <span class="ns-brand-tag">{html.escape(copy["brand_tagline"])}</span>
            </div>
            """,
            unsafe_allow_html=True,
        )
    st.markdown('<div class="ns-header-divider"></div>', unsafe_allow_html=True)

    # Centered hero + upload card before upload; clean 35/65 two-panel workspace after upload
    active_file = st.session_state.get("_active_file")
    if active_file is None:
        _, center_col, _ = st.columns([0.55, 2.2, 0.55])
        with center_col:
            _render_hero(copy)
            with st.container(border=True):
                st.markdown(
                    f'<span class="ns-command-pill">{html.escape(copy["card_pill"])}</span>',
                    unsafe_allow_html=True,
                )
                uploaded_file = st.file_uploader(
                    copy["uploader_label"],
                    type=["jpg", "jpeg", "png", "pdf"],
                    label_visibility="collapsed",
                    key="main_uploader",
                )
                st.markdown(
                    f"""
                    <div class="ns-card-bottom">
                        <span>{html.escape(copy["card_footer_left"])}</span>
                        <span>{html.escape(copy["card_footer_right"])}</span>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

            st.markdown(
                f"""
                <div class="ns-safety-caption">
                    <strong>{html.escape(copy["safety_note_bold"])}</strong> — {html.escape(copy["safety_note_body"])}
                </div>
                """,
                unsafe_allow_html=True,
            )

            # Sample mode for interviewers & quick testing
            available_samples = [(fname, label_key) for fname, label_key in SAMPLE_OPTIONS if (SAMPLES_DIR / fname).exists()]
            if available_samples:
                st.caption(copy["try_sample_label"])
                s_cols = st.columns(len(available_samples), gap="small")
                for idx, (fname, label_key) in enumerate(available_samples):
                    with s_cols[idx]:
                        if st.button(f"📄 {copy[label_key]}", key=f"sample_{fname}", width="stretch"):
                            raw_bytes = (SAMPLES_DIR / fname).read_bytes()
                            validation = validate_upload(fname, raw_bytes)
                            if validation.is_valid:
                                st.session_state["_active_file"] = {
                                    "name": fname,
                                    "bytes": raw_bytes,
                                    "validation": validation,
                                }
                                st.session_state["last_file_digest"] = hashlib.sha256(raw_bytes).hexdigest()
                                st.session_state["explanations_by_lang"] = {}
                                for stale_key in (
                                    "last_extraction",
                                    "last_quality",
                                    "pdf_page_cache",
                                    "preview_zoom",
                                    "preview_rotation",
                                    "preview_page",
                                    "show_copy_box",
                                    "show_share_box",
                                    "ai_consent_ok",
                                    "feedback_given",
                                ):
                                    st.session_state.pop(stale_key, None)
                                st.rerun()

            if uploaded_file is not None:
                raw_bytes = uploaded_file.getvalue()
                validation = validate_upload(uploaded_file.name, raw_bytes)
                if not validation.is_valid:
                    st.error(_localized_validation_error(validation, lang))
                    return
                st.session_state["_active_file"] = {
                    "name": uploaded_file.name,
                    "bytes": raw_bytes,
                    "validation": validation,
                }
                st.session_state["last_file_digest"] = hashlib.sha256(raw_bytes).hexdigest()
                st.session_state["explanations_by_lang"] = {}
                for stale_key in (
                    "last_extraction",
                    "last_quality",
                    "pdf_page_cache",
                    "preview_zoom",
                    "preview_rotation",
                    "preview_page",
                    "show_copy_box",
                    "show_share_box",
                    "ai_consent_ok",
                    "feedback_given",
                ):
                    st.session_state.pop(stale_key, None)
                st.rerun()
        return

    if st.button(f"← {copy['start_over_label']}", key="btn_start_over"):
        for key in (
            "_active_file",
            "last_file_digest",
            "explanations_by_lang",
            "last_extraction",
            "last_quality",
            "pdf_page_cache",
            "preview_zoom",
            "preview_rotation",
            "preview_page",
            "show_copy_box",
            "show_share_box",
            "ai_consent_ok",
            "feedback_given",
        ):
            st.session_state.pop(key, None)
        st.rerun()

    filename = active_file["name"]
    file_bytes = active_file["bytes"]
    validation = active_file["validation"]

    extraction = st.session_state.get("last_extraction")
    if extraction is None:
        try:
            with st.spinner(copy["extract_spinner"]):
                extraction = extract_text(validation.file_type, file_bytes)
            st.session_state["last_extraction"] = extraction
        except Exception:
            st.error(copy["extract_unexpected"])
            return

    quality = st.session_state.get("last_quality")
    if quality is None and validation.file_type == "image":
        quality = check_image_quality(file_bytes)
        st.session_state["last_quality"] = quality

    mask_result = mask_sensitive_data(extraction.text)
    max_session, max_daily = get_usage_limits()
    daily_tracker = _get_daily_tracker(max_daily)
    session_used = int(st.session_state.get("session_ai_requests", 0))

    saved_explanation = st.session_state.get("explanations_by_lang", {}).get(lang)
    explanation_obj = saved_explanation if isinstance(saved_explanation, NoticeExplanation) else None
    report = verify_explanation(explanation_obj, extraction.text) if explanation_obj is not None else None
    overall_status = get_overall_verification_status(report, extraction.text)

    field_summary = None
    if explanation_obj is not None and report is not None:
        dl_suggestion = suggest_deadline(
            dates=report.dates,
            summary=explanation_obj.summary,
            action_steps=explanation_obj.action_steps,
            extracted_text=extraction.text,
        )
        notice_item = extract_notice_date_item(report.dates)
        field_summary = build_field_status_summary(
            explanation=explanation_obj,
            report=report,
            extracted_text=extraction.text,
            notice_date_item=notice_item,
            deadline_source=dl_suggestion.source,
        )

    _render_overall_status_bar(overall_status, field_summary, copy)

    # Responsive two-panel document analyzer workspace: 32% left preview, 68% right analysis
    col_left, col_right = st.columns([0.32, 0.68], gap="large")
    with col_left:
        explain_clicked = _render_left_panel(
            filename=filename,
            file_bytes=file_bytes,
            validation=validation,
            extraction=extraction,
            quality=quality if validation.file_type == "image" else None,
            mask_result=mask_result,
            session_used=session_used,
            max_session=max_session,
            explanation=explanation_obj,
            report=report,
            overall_status=overall_status,
            lang=lang,
            copy=copy,
        )

    if explain_clicked:
        if session_used >= max_session:
            with col_right:
                st.error(copy["session_limit_reached"].format(used=session_used, limit=max_session))
        elif not daily_tracker.consume():
            used_today, limit_today = daily_tracker.status()
            with col_right:
                st.error(copy["daily_limit_reached"].format(used=used_today, limit=limit_today))
        else:
            st.session_state["session_ai_requests"] = session_used + 1
            mime_type = get_mime_type(filename)
            try:
                with st.spinner(copy["ai_spinner"]):
                    explanation = explain_document(
                        file_bytes=file_bytes,
                        mime_type=mime_type,
                        language=lang,
                    )
                st.session_state.setdefault("explanations_by_lang", {})[lang] = explanation
                st.rerun()
            except LLMError as exc:
                with col_right:
                    st.error(_localized_llm_error(exc, lang))

    with col_right:
        _render_right_panel(
            explanation=explanation_obj,
            report=report,
            extracted_text=extraction.text,
            overall_status=overall_status,
            copy=copy,
        )


if __name__ == "__main__":
    main()
