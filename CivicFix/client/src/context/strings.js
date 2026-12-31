// Each row contains the English, Hindi and Telugu strings in that order.
const source = `
alertsShort|Alerts|सूचनाएँ|నోటీసులు
usersShort|Users|उपयोगकर्ता|యూజర్లు
unitsShort|Departments & wards|विभाग और वार्ड|విభాగాలు, వార్డులు
staffOnly|Staff access|कर्मचारी प्रवेश|సిబ్బంది ప్రవేశం
capsOn|Caps Lock is on|कैप्स लॉक चालू है|క్యాప్స్ లాక్ ఆన్‌లో ఉంది
matches|Passwords match|पासवर्ड मेल खाते हैं|పాస్‌వర్డ్‌లు సరిపోలాయి
recentLimit|Search covers the most recent 120 complaints.|खोज में नवीनतम 120 शिकायतें शामिल हैं।|గత 120 ఫిర్యాదుల్లో వెతకవచ్చు.
fromDate|From|से|ప్రారంభ తేదీ
toDate|To|तक|ముగింపు తేదీ
areaLabel|City or area|शहर या क्षेत्र|నగరం లేదా ప్రాంతం
deptLabel|Department|विभाग|విభాగం
openCount|Open complaints|खुली शिकायतें|పెండింగ్ ఫిర్యాదులు
slaLabel|Within service deadline|समय सीमा के भीतर|గడువులోపు
resolutionTime|Average repair time|औसत समाधान समय|సగటు పరిష్కార సమయం
emergencyTime|Emergency response|आपातकालीन प्रतिक्रिया|అత్యవసర స్పందన
flagRate|Suspected fake reports|संदिग्ध शिकायतें|అనుమానాస్పద ఫిర్యాదులు
duplicateRate|Duplicate reports|दोहराई गई शिकायतें|నకిలీ ప్రతులు
submittedAt|Submitted on|दर्ज करने की तारीख|ఫిర్యాదు తేదీ
noWorker|Unassigned|आवंटित नहीं|కేటాయించలేదు
duplicateCases|Duplicates|दोहराई गई|మళ్లీ వచ్చినవి
photoReview|Photo review|फ़ोटो की समीक्षा|ఫోటో సమీక్ష
dataView|Chart view|चार्ट दृश्य|చార్ట్ వీక్షణ
rate|Resolved|समाधान|పరిష్కారం
count|Count|संख्या|సంఖ్య
otherReports|Other reports|अन्य शिकायतें|ఇతర ఫిర్యాదులు
uncategorized|Unspecified|अनिर्दिष्ट|వివరాలు లేవు
escalated|Escalated|आगे भेजी गईं|పై అధికారికి పంపినవి
departmentOutcomes|Repairs by department|विभाग के अनुसार मरम्मत|విభాగాల వారీగా మరమ్మతులు
wardStats|Complaints by ward|वार्ड के अनुसार शिकायतें|వార్డుల వారీగా ఫిర్యాదులు
recurringAreas|Recurring issues by area|क्षेत्र के अनुसार बार-बार आने वाली समस्याएँ|తరచూ సమస్యలు వచ్చే ప్రాంతాలు
workerPerformance|Worker performance|कर्मचारी का प्रदर्शन|సిబ్బంది పనితీరు
privacySummary|Personal details are hidden|व्यक्तिगत जानकारी छिपी है|వ్యక్తిగత వివరాలు కనిపించవు
servicePerformance|Service standards and response times|सेवा मानक और प्रतिक्रिया समय|సేవా ప్రమాణాలు, స్పందన సమయం
allReports|All complaints|सभी शिकायतें|అన్ని ఫిర్యాదులు
queueTitle|Complaint queue|शिकायतों की सूची|ఫిర్యాదుల జాబితా
allJobs|All tasks|सभी कार्य|అన్ని పనులు
activeWork|Active work|चल रहे कार्य|కొనసాగుతున్న పనులు
assignedJobs|Assigned tasks|सौंपे गए कार्य|కేటాయించిన పనులు
needsAck|Awaiting acknowledgement|स्वीकृति की प्रतीक्षा|అంగీకారం అవసరం
needsApproval|Needs approval|स्वीकृति आवश्यक|ఆమోదం అవసరం
photoScan|Check a photo|फ़ोटो जाँचें|ఫొటో తనిఖీ
scanInfo|Check for reused photos and missing camera information. Review the evidence before deciding.|दोबारा इस्तेमाल की गई फ़ोटो और कैमरा जानकारी जाँचें। निर्णय से पहले प्रमाण देखें।|మళ్లీ వాడిన ఫొటోలు, కెమెరా వివరాలు తనిఖీ చేయండి. నిర్ణయం తీసుకునే ముందు ఆధారాలను చూడండి.
scanFile|Select photo|फ़ोटो चुनें|ఫొటో ఎంచుకోండి
overdue|Overdue|समय सीमा पार|గడువు దాటినవి
allQueue|All cases|सभी मामले|అన్ని కేసులు
noTasks|No tasks in this view.|कोई कार्य नहीं है।|ఇక్కడ పనులేవీ లేవు.
staffFind|Search ID, title, ward or worker|आईडी, शीर्षक, वार्ड या कर्मचारी खोजें|ఐడీ, శీర్షిక, వార్డు లేదా సిబ్బంది వెతకండి
stepsDone|Steps complete|चरण पूरे हुए|పూర్తయిన దశలు
commonIssues|Common issues|आम समस्याएँ|తరచూ వచ్చే సమస్యలు
roadShort|Potholes|गड्ढे|రోడ్డు గుంతలు
wasteShort|Garbage|कचरा|చెత్త
lightShort|Streetlights|स्ट्रीट लाइट|వీధి దీపాలు
waterShort|Leaks|रिसाव|నీటి లీకులు
reportsFound|Matching reports|मिलती शिकायतें|సరిపోలిన ఫిర్యాదులు
printQr|Print receipt|रसीद प्रिंट करें|రసీదు ప్రింట్ చేయండి
receiptTitle|Complaint receipt|शिकायत रसीद|ఫిర్యాదు రసీదు
reviewFirst|A repair is ready for your review|मरम्मत की जाँच करें|మరమ్మతు ఎలా జరిగిందో పరిశీలించండి
checkRepair|Check the work and confirm or reopen the report.|काम जाँचें और पुष्टि करें या शिकायत फिर खोलें।|పనిని పరిశీలించి ధృవీకరించండి లేదా ఫిర్యాదును మళ్లీ తెరవండి.
listView|List|सूची|జాబితా
cardsView|Cards|कार्ड|కార్డులు
reportView|Display reports|शिकायतों का दृश्य|ఫిర్యాదుల ప్రదర్శన
signInMethod|Sign-in method|साइन इन विधि|లాగిన్ విధానం
googleAccess|Google account|Google खाता|Google ఖాతా
emailAccess|Email and password|ईमेल और पासवर्ड|ఈమెయిల్, పాస్‌వర్డ్
googleAccessHelp|Use your Google account to sign in. Manage your Google password in your Google Account settings.|साइन इन करने के लिए अपने Google खाते का उपयोग करें। Google खाते की सेटिंग में अपना पासवर्ड प्रबंधित करें।|Google ఖాతాతో లాగిన్ అవ్వండి. Google ఖాతా సెట్టింగ్‌లలో మీ Google పాస్‌వర్డ్ మార్చుకోవచ్చు.
appearance|Appearance|दिखावट|రూపం
accountSettings|Account settings|खाता सेटिंग|ఖాతా సెట్టింగులు
trackSubtitle|See updates, confirm repairs or reopen a complaint.|अपडेट देखें, मरम्मत की पुष्टि करें या शिकायत फिर खोलें।|స్థితిని చూడండి, మరమ్మతును ధృవీకరించండి లేదా ఫిర్యాదును మళ్లీ తెరవండి.
reviewGuidance|Choose a different filter or refresh to check for new reports.|अन्य फ़िल्टर चुनें या नई शिकायतों के लिए रीफ़्रेश करें।|వేరే ఫిల్టర్ ఎంచుకోండి లేదా కొత్త ఫిర్యాదుల కోసం రిఫ్రెష్ చేయండి.
seeAllReports|View all reports|सभी शिकायतें देखें|అన్ని ఫిర్యాదులు చూడండి
expandMenu|Expand menu|मेनू खोलें|మెనూ విస్తరించండి
compactMenu|Collapse menu|मेनू छोटा करें|మెనూ కుదించండి
reviewShort|Review|समीक्षा|సమీక్ష
profileShort|Profile|प्रोफ़ाइल|ప్రొఫైల్
loadingGoogle|Loading Google…|Google लोड हो रहा है…|Google లోడ్ అవుతోంది…
checkingSignIn|Signing you in…|साइन इन हो रहा है…|లాగిన్ అవుతోంది…
serverStarting|Connecting to CivicFix. The first visit can take a little longer.|CivicFix से जुड़ रहे हैं। पहली बार थोड़ा समय लग सकता है।|CivicFixకు కనెక్ట్ అవుతోంది. మొదటిసారి కాస్త సమయం పట్టవచ్చు.
sessionCheck|Checking your session…|आपका सत्र जाँच रहे हैं…|మీ లాగిన్‌ను తనిఖీ చేస్తున్నాం…
sessionUnavailable|We couldn't check your session. Check your connection and try again.|सत्र की जाँच नहीं हो सकी। कनेक्शन जाँचकर फिर कोशिश करें।|మీ లాగిన్‌ను తనిఖీ చేయలేకపోయాం. కనెక్షన్‌ చూసి మళ్లీ ప్రయత్నించండి.
skipMain|Skip to content|मुख्य सामग्री पर जाएँ|ప్రధాన విషయానికి వెళ్లండి
checks|Verification checks|सत्यापन जाँच|ధృవీకరణ తనిఖీలు
pass|Passed|सफल|సరైనది
flag|Check needed|जाँच आवश्यक|పరిశీలన అవసరం
live_capture_gate|Camera and consent|कैमरा और सहमति|కెమెరా, సమ్మతి
gps_accuracy|GPS accuracy|GPS सटीकता|GPS కచ్చితత్వం
photo_submit_distance|Distance between photo and submission|फ़ोटो और रिपोर्ट के स्थान की दूरी|ఫోటో, ఫిర్యాదు సమర్పించిన స్థానాల మధ్య దూరం
ward_boundary|Ward boundary|वार्ड सीमा|వార్డు సరిహద్దు
spoofing_signals|Location consistency|स्थान की संगति|స్థాన వివరాల సరిపోలిక
problem_image_match|AI category match|AI से श्रेणी मिलान|AI సమస్య రకం తనిఖీ
image_quality_and_reuse|Photo quality and reuse|फ़ोटो की गुणवत्ता और पुनः उपयोग|ఫోటో నాణ్యత, పునర్వినియోగం
electronic_screen_detection|Electronic screen detection|इलेक्ट्रॉनिक स्क्रीन की पहचान|ఎలక్ట్రానిక్ స్క్రీన్ గుర్తింపు
NEEDS_MANUAL_REVIEW|Waiting for manual review|मानव समीक्षा की प्रतीक्षा|మానవ సమీక్ష పెండింగ్‌లో ఉంది
AUTO_APPROVED|Automated checks passed|स्वचालित जाँच सफल|స్వయంచాలక తనిఖీలు పూర్తయ్యాయి
MANUALLY_APPROVED|Manually approved|एडमिन ने स्वीकृत किया|అడ్మిన్ ఆమోదించారు
MORE_INFO_REQUESTED|More information requested|अधिक जानकारी चाहिए|మరింత సమాచారం కావాలి
REJECTED|Rejected after review|समीक्षा के बाद अस्वीकृत|సమీక్ష తర్వాత తిరస్కరించారు
replySent|Explanation submitted|स्पष्टीकरण भेजा गया|వివరణ పంపబడింది
explanation|Additional information for the reviewer|समीक्षक के लिए अतिरिक्त जानकारी|సమీక్షకునికి అదనపు సమాచారం
sendReply|Send explanation|स्पष्टीकरण भेजें|వివరణ పంపండి
history|Activity history|गतिविधि इतिहास|కార్యకలాపాల చరిత్ర
trackHelp|Enter the ID you received when you submitted your complaint.|शिकायत भेजने के बाद मिली आईडी डालें।|ఫిర్యాదు పంపినప్పుడు అందుకున్న ఐడీ నమోదు చేయండి.
notFound|No accessible complaint found. Check the ID.|शिकायत नहीं मिली। आईडी जाँचें।|ఫిర్యాదు కనుగొనబడలేదు. ఐడీని తనిఖీ చేయండి.
reportLocation|Submission location|शिकायत का स्थान|సమర్పించిన స్థానం
deadline|Repair due|मरम्मत की समय सीमा|మరమ్మతు గడువు
feedback|Feedback|प्रतिक्रिया|అభిప్రాయం
verifyRepair|Verify the repair|मरम्मत की पुष्टि करें|మరమ్మతును ధృవీకరించండి
confirmRepair|Confirm repair|पुष्टि करें|ధృవీకరించండి
reopen|Reopen complaint|शिकायत फिर खोलें|ఫిర్యాదును తిరిగి తెరవండి
communityInfo|Support a report or confirm that the issue is still present.|किसी शिकायत का समर्थन करें या समस्या अभी भी होने की पुष्टि करें।|ఫిర్యాదుకు మద్దతు ఇవ్వండి లేదా సమస్య ఇంకా ఉందని నిర్ధారించండి.
adminTitle|Administrator dashboard|एडमिन डैशबोर्ड|అడ్మిన్ డాష్‌బోర్డ్
runOverdue|Check overdue cases|विलंबित मामले देखें|గడువు దాటిన కేసులు చూడండి
Citizens|Citizens|नागरिक|పౌరులు
Officers|Officers|अधिकारी|అధికారులు
Workers|Workers|कर्मचारी|సిబ్బంది
Total Complaints|Total complaints|कुल शिकायतें|మొత్తం ఫిర్యాదులు
Avg Resolution|Average resolution|औसत समाधान समय|సగటు పరిష్కార సమయం
analytics|Overview|अवलोकन|అవలోకనం
metrics|Performance|प्रदर्शन|పనితీరు
accounts|Manage users|खाते प्रबंधित करें|ఖాతాల నిర్వహణ
oversight|Photo checks|फ़ोटो जाँच|ఫోటో తనిఖీలు
wards|Departments and wards|विभाग और वार्ड|విభాగాలు, వార్డులు
settings|Settings|सेटिंग्स|సెట్టింగులు
audit|Audit log|ऑडिट लॉग|ఆడిట్ లాగ్
pending|Needs review|समीक्षा आवश्यक|సమీక్ష అవసరం
appeals|Appeals|अपीलें|అప్పీలు
approved|Approved|स्वीकृत|ఆమోదించారు
approve|Approve complaint|शिकायत स्वीकार करें|ఫిర్యాదును ఆమోదించండి
reject|Reject submission|शिकायत अस्वीकार करें|ఫిర్యాదును తిరస్కరించండి
more_info|Request more information|अधिक जानकारी माँगें|మరింత సమాచారం అడగండి
reviewNote|Reviewer note|समीक्षक की टिप्पणी|సమీక్షకుని గమనిక
noReview|No complaints in this queue.|इस सूची में कोई शिकायत नहीं है।|ఈ జాబితాలో ఫిర్యాదులు లేవు.
heroLine1|Your city.|आपका शहर।|మీ నగరం.
heroLine2|Your voice.|आपकी आवाज़।|మీ స్వరం.
heroCopy|Report local issues, follow repairs and help make your neighbourhood better.|स्थानीय समस्याएँ दर्ज करें, मरम्मत की प्रगति देखें और अपने इलाके को बेहतर बनाएँ।|స్థానిక సమస్యలను నివేదించండి, మరమ్మతుల పురోగతి తెలుసుకోండి, మీ ప్రాంతాన్ని మెరుగుపరచండి.
welcomeBack|Welcome back|फिर से स्वागत है|తిరిగి స్వాగతం
signInInfo|Sign in to your CivicFix account to continue.|आगे बढ़ने के लिए अपने CivicFix खाते में साइन इन करें।|కొనసాగడానికి మీ CivicFix ఖాతాలోకి లాగిన్ అవ్వండి.
adminSignIn|Admin sign in|एडमिन लॉगिन|అడ్మిన్ లాగిన్
staffSignIn|Staff sign in|कर्मचारी लॉगिन|సిబ్బంది లాగిన్
officerSignIn|Officer sign in|अधिकारी लॉगिन|అధికారి లాగిన్
workerSignIn|Field worker sign in|फ़ील्ड कर्मचारी लॉगिन|క్షేత్ర సిబ్బంది లాగిన్
citizenSignIn|Citizen sign in|नागरिक लॉगिन|పౌర లాగిన్
adminInfo|Use your administrator account to review reports and manage activity.|शिकायतों और गतिविधियों की समीक्षा के लिए एडमिन खाते से साइन इन करें।|ఫిర్యాదులు, కార్యకలాపాలను సమీక్షించడానికి అడ్మిన్ ఖాతాను ఉపయోగించండి.
staffInfo|Use the account created by your administrator.|अपने एडमिन द्वारा बनाया गया खाता इस्तेमाल करें।|అడ్మిన్ సృష్టించిన ఖాతాను ఉపయోగించండి.
createAccount|Create an account|खाता बनाएँ|ఖాతా సృష్టించండి
newAccountInfo|Register as a citizen to report and track issues.|शिकायत दर्ज करने और उसकी स्थिति देखने के लिए नागरिक के रूप में पंजीकरण करें।|ఫిర్యాదు చేసి, స్థితి తెలుసుకోవడానికి పౌరుడిగా నమోదు చేసుకోండి.
emailAddress|Email address|ईमेल पता|ఇమెయిల్ చిరునామా
emailHint|Enter your email|अपना ईमेल लिखें|మీ ఇమెయిల్ నమోదు చేయండి
passwordHint|Enter your password|पासवर्ड लिखें|మీ పాస్‌వర్డ్ నమోదు చేయండి
passwordRule|At least 8 characters|कम से कम 8 अक्षर|కనీసం 8 అక్షరాలు
repeatPassword|Repeat your password|पासवर्ड फिर से लिखें|పాస్‌వర్డ్ మళ్ళీ నమోదు చేయండి
showPassword|Show password|पासवर्ड दिखाएँ|పాస్‌వర్డ్ చూపించు
hidePassword|Hide password|पासवर्ड छिपाएँ|పాస్‌వర్డ్ దాచు
mismatch|The passwords do not match.|दोनों पासवर्ड अलग हैं।|పాస్‌వర్డ్‌లు సరిపోలడం లేదు.
invalidRegistration|Check your name, city, email and password. Use 8 or more characters and at most 72 bytes.|नाम, शहर, ईमेल और पासवर्ड जाँचें। कम से कम 8 अक्षर और अधिकतम 72 बाइट रखें।|పేరు, నగరం, ఇమెయిల్, పాస్‌వర్డ్ తనిఖీ చేయండి. కనీసం 8 అక్షరాలు, గరిష్ఠంగా 72 బైట్లు.
invalidLogin|Check your email, password and sign-in page. You need an active account.|ईमेल, पासवर्ड और लॉगिन पेज जाँचें। खाता सक्रिय होना चाहिए।|ఇమెయిల్, పాస్‌వర్డ్, లాగిన్ పేజీ తనిఖీ చేయండి. ఖాతా సక్రియంగా ఉండాలి.
existing|This email is already registered. Sign in to continue.|यह ईमेल पंजीकृत है। साइन इन करें।|ఈ ఇమెయిల్ ఇప్పటికే నమోదైంది. లాగిన్ అవ్వండి.
tooMany|Too many attempts. Please try again later.|बहुत अधिक प्रयास हुए। थोड़ी देर बाद कोशिश करें।|చాలాసార్లు ప్రయత్నించారు. కాసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.
unavailable|Could not reach CivicFix. Please try again.|CivicFix से संपर्क नहीं हुआ। फिर कोशिश करें।|CivicFix కనెక్ట్ కాలేదు. మళ్లీ ప్రయత్నించండి.
pleaseWait|Please wait…|कृपया प्रतीक्षा करें…|దయచేసి వేచి ఉండండి…
signIn|Sign in|साइन इन करें|లాగిన్ అవ్వండి
signOut|Sign out|साइन आउट|లాగౌట్
profile|My profile|मेरी प्रोफ़ाइल|నా ప్రొఫైల్
save|Save changes|बदलाव सहेजें|మార్పులు సేవ్ చేయండి
saved|Changes saved|बदलाव सहेजे गए|మార్పులు సేవ్ అయ్యాయి
welcome|Hello|नमस्ते|నమస్కారం
quickActions|Quick actions|त्वरित कार्य|త్వరిత చర్యలు
quickReport|Report an issue|समस्या दर्ज करें|సమస్యను నివేదించండి
quickLocateGps|Locate me|मेरा स्थान|నా స్థానం
quickTrackBtn|Track complaint|शिकायत देखें|ఫిర్యాదు స్థితి
quickCommunity|Community|समुदाय|కమ్యూనిటీ
quickLiveMap|Live map|लाइव नक्शा|లైవ్ మ్యాప్
myReports|My complaints|मेरी शिकायतें|నా ఫిర్యాదులు
noReports|You haven’t reported any issues yet.|आपने अभी तक कोई समस्या दर्ज नहीं की है।|మీరు ఇంకా ఏ సమస్యను నివేదించలేదు.
reportPrompt|Start with one photo of the problem and your current location.|समस्या की एक तस्वीर और अपने वर्तमान स्थान के साथ शुरुआत करें।|సమస్య ఫోటో, మీ ప్రస్తుత స్థానంతో ప్రారంభించండి.
all|All|सभी|అన్నీ
active|Active|सक्रिय|చురుకుగా ఉన్నవి
resolved|Resolved|हल हुईं|పరిష్కరించినవి
review|Under review|समीक्षाधीन|సమీక్షలో
attention|Needs your response|आपका जवाब चाहिए|మీ స్పందన అవసరం
trackId|Complaint ID|शिकायत आईडी|ఫిర్యాదు ఐడీ
trackHint|Enter a complaint ID|शिकायत आईडी लिखें|ఫిర్యాదు ఐడీ నమోదు చేయండి
viewTimeline|View timeline|समयरेखा देखें|పురోగతి చూడండి
retry|Try again|फिर कोशिश करें|మళ్లీ ప్రయత్నించండి
liveGps|Live location|वर्तमान स्थान|ప్రస్తుత స్థానం
getLocation|Get live location|वर्तमान स्थान लें|ప్రస్తుత స్థానాన్ని పొందండి
refresh|Refresh|ताज़ा करें|మళ్లీ పొందండి
locating|Getting location…|स्थान मिल रहा है…|స్థానాన్ని పొందుతోంది…
gpsDenied|Allow location access in your browser settings, then try again.|ब्राउज़र सेटिंग में स्थान की अनुमति दें और फिर कोशिश करें।|బ్రౌజర్ సెట్టింగుల్లో స్థానానికి అనుమతి ఇచ్చి మళ్లీ ప్రయత్నించండి.
gpsFailed|Turn on location services, move outdoors if safe and try again.|स्थान सेवा चालू करें, सुरक्षित हो तो बाहर जाएँ और फिर कोशिश करें।|లొకేషన్ ఆన్ చేసి, సురక్షితమైతే బయటకు వెళ్లి మళ్లీ ప్రయత్నించండి.
secureOnly|Camera and location need HTTPS or localhost.|कैमरा और स्थान के लिए HTTPS या localhost चाहिए।|కెమెరా, స్థానం కోసం HTTPS లేదా localhost అవసరం.
gpsNeed|Allow GPS to place the issue on the map. We check again when you take the photo and submit.|नक्शे पर समस्या दिखाने के लिए स्थान की अनुमति दें। फ़ोटो लेते और भेजते समय फिर जाँच होगी।|మ్యాప్‌లో చూపించడానికి స్థానానికి అనుమతించండి. ఫోటో తీసేటప్పుడు, పంపేటప్పుడు మళ్లీ తనిఖీ చేస్తాం.
gpsWeak|Low accuracy. Retry outdoors or submit for manual review.|सटीकता कम है। बाहर फिर कोशिश करें या मानव समीक्षा के लिए भेजें।|కచ్చితత్వం తక్కువ. బయట మళ్లీ ప్రయత్నించండి లేదా మానవ సమీక్షకు పంపండి.
accuracy|Accuracy|सटीकता|కచ్చితత్వం
photo|Live photo|लाइव फ़ोटो|లైవ్ ఫోటో
openCamera|Open camera|कैमरा खोलें|కెమెరా తెరవండి
capture|Take photo|फ़ोटो लें|ఫోటో తీయండి
retake|Retake photo|दोबारा लें|మళ్లీ తీయండి
cancel|Cancel|रद्द करें|రద్దు చేయండి
switchCam|Switch camera|कैमरा बदलें|కెమెరా మార్చండి
cameraError|Allow camera access, close other camera apps and try again.|कैमरे की अनुमति दें, दूसरे कैमरा ऐप बंद करें और फिर कोशिश करें।|కెమెరాకు అనుమతి ఇచ్చి, ఇతర కెమెరా యాప్‌లను మూసి మళ్లీ ప్రయత్నించండి.
photoReady|One geo-tagged photo ready|स्थान वाली एक फ़ोटो तैयार है|స్థానంతో ఒక ఫోటో సిద్ధంగా ఉంది
cameraHint|Take one clear photo of the actual issue. Avoid screens and faces.|समस्या की एक साफ़ फ़ोटो लें। स्क्रीन और चेहरों को तस्वीर से बाहर रखें।|అసలు సమస్యను స్పష్టంగా ఒక్క ఫోటో తీయండి. స్క్రీన్లు, ముఖాలను చిత్రంలో ఉంచవద్దు.
category|Problem category|समस्या का प्रकार|సమస్య రకం
choose|Choose a category|श्रेणी चुनें|రకాన్ని ఎంచుకోండి
details|Issue details|समस्या का विवरण|సమస్య వివరాలు
title|Short title|संक्षिप्त शीर्षक|చిన్న శీర్షిక
description|Description|विवरण|వివరణ
descriptionHint|What happened and who is affected?|क्या हुआ और किसे परेशानी हो रही है?|ఏమి జరిగింది, ఎవరికి ఇబ్బంది కలుగుతోంది?
landmark|Address or nearby landmark|पता या पास का स्थल|చిరునామా లేదా సమీప గుర్తు
optional|Optional|वैकल्पिक|ఐచ్ఛికం
submit|Submit complaint|शिकायत भेजें|ఫిర్యాదు పంపండి
checking|Checking photo…|फ़ोटो की जाँच हो रही है…|ఫోటో తనిఖీ చేస్తోంది…
submitting|Submitting…|भेज रहे हैं…|పంపుతోంది…
privacy|Keep my photo and precise location private from other citizens|मेरी फ़ोटो और सटीक स्थान दूसरे नागरिकों से छिपाएँ|ఇతర పౌరులకు నా ఫోటో, ఖచ్చితమైన స్థానం చూపించవద్దు
consent|I agree to share this photo and live GPS with CivicFix for verification and repair.|मैं जाँच और मरम्मत के लिए फ़ोटो और वर्तमान स्थान CivicFix से साझा करने के लिए सहमत हूँ।|తనిఖీ, మరమ్మతు కోసం ఫోటో, ప్రస్తుత స్థానాన్ని CivicFixతో పంచుకోవడానికి అంగీకరిస్తున్నాను.
limitations|AI and GPS checks can make mistakes. An administrator reviews uncertain or suspicious reports.|AI और GPS जाँच में गलतियाँ हो सकती हैं। संदिग्ध या अनिश्चित शिकायतें एडमिन जाँचते हैं।|AI, GPS తనిఖీల్లో పొరపాట్లు జరగవచ్చు. సందేహాస్పద ఫిర్యాదులను అడ్మిన్ సమీక్షిస్తారు.
submitted|Complaint received|शिकायत प्राप्त हुई|ఫిర్యాదు అందింది
pendingReview|Saved for manual review|मानव समीक्षा के लिए सहेजी गई|మానవ సమీక్ష కోసం సేవ్ అయింది
pendingInfo|An administrator will check the evidence. Track this ID for updates.|एडमिन सबूत की जाँच करेंगे। अपडेट के लिए इस आईडी से स्थिति देखें।|అడ్మిన్ ఆధారాలను తనిఖీ చేస్తారు. ఈ ఐడీతో పురోగతి చూడండి.
readyInfo|Your report has been sent to the relevant department.|आपकी रिपोर्ट संबंधित विभाग को भेजी गई है।|మీ ఫిర్యాదు సంబంధిత విభాగానికి పంపబడింది.
retakeNeeded|Retake the live photo with a fresh GPS reading.|नए GPS स्थान के साथ फ़ोटो दोबारा लें।|తాజా GPS స్థానంతో మళ్లీ ఫోటో తీయండి.
voice|Dictate description|बोलकर विवरण भरें|వివరణ చెప్పండి
stop|Stop|रोकें|ఆపండి
voiceUnavailable|Voice input unavailable. Type the description instead.|आवाज़ उपलब्ध नहीं है। विवरण लिखें।|వాయిస్ అందుబాటులో లేదు. వివరాలు టైప్ చేయండి.
similar|Similar reports nearby|पास की मिलती-जुलती शिकायतें|దగ్గరలో ఇలాంటి ఫిర్యాదులు
support|Support|समर्थन दें|మద్దతు
stillExists|Still present|समस्या बनी है|ఇంకా ఉంది
supported|Supported|समर्थन दिया|మద్దతు ఇచ్చారు
mapInfo|Explore reported issues. Private locations are approximate.|दर्ज समस्याएँ देखें। निजी स्थान अनुमानित हैं।|నమోదైన సమస్యలను చూడండి. వ్యక్తిగత స్థానాలు సుమారుగా చూపబడతాయి.
mapSearch|Search by ID, title or landmark|आईडी, शीर्षक या स्थल से खोजें|ఐడీ, శీర్షిక లేదా గుర్తుతో వెతకండి
search|Search|खोजें|వెతకండి
clusters|Clusters|समूह|సమూహాలు
heatmap|Heatmap|हीटमैप|హీట్ మ్యాప్
cities|All cities|सभी शहर|అన్ని నగరాలు
categories|All categories|सभी श्रेणियाँ|అన్ని రకాలు
statuses|All statuses|सभी स्थितियाँ|అన్ని స్థితులు
noPublic|No matching public reports yet.|अभी कोई सार्वजनिक शिकायत नहीं मिली।|సరిపోలిన ప్రజా ఫిర్యాదులు ఇంకా లేవు.
close|Close|बंद करें|మూసివేయండి
back|Back|वापस|వెనుకకు
priority|Priority|प्राथमिकता|ప్రాధాన్యత
viewMap|Open map|नक्शा खोलें|మ్యాప్ తెరవండి
darkMode|Dark mode|डार्क मोड|డార్క్ మోడ్
lightMode|Light mode|लाइट मोड|లైట్ మోడ్
rejected|Rejected|अस्वीकृत|తిరస్కరించబడింది
noMatches|No complaints in this group|इस समूह में कोई शिकायत नहीं है|ఈ విభాగంలో ఫిర్యాదులు లేవు
menu|Menu|मेन्यू|మెనూ
gpsTrackingActive|Live GPS tracking active|लाइव GPS ट्रैकिंग चालू है|లైవ్ GPS ట్రాకింగ్ సక్రియంగా ఉంది
capturedPlace|Captured place details|कैप्चर किए गए स्थान का विवरण|గుర్తించిన ప్రదేశ వివరాలు
describeLocationInReport|Include live location description in report|रिपोर्ट में लाइव स्थान का विवरण जोड़ें|నివేదికలో లైవ్ స్థాన వివరణను చేర్చండి
insertPlaceDesc|Insert place into description|विवरण में स्थान जोड़ें|వివరణలో ప్రదేశాన్ని చేర్చండి
placeSummaryHintPrivate|Privacy mode keeps exact GPS private publicly; ward and city are described.|गोपनीयता मोड में सटीक GPS सार्वजनिक रूप से छिपा रहता है; वार्ड और शहर दर्ज होते हैं।|గోప్యతా మోడ్‌లో ఖచ్చితమైన GPS బహిరంగంగా దాచబడుతుంది; వార్డు, నగరం మాత్రమే చేర్చబడతాయి.
ward|Ward|वार्ड|వార్డు
village|Village|गाँव|గ్రామం
mandal|Mandal|मंडल|మండలం
city|City|शहर|నగరం
district|District|ज़िला|జిల్లా
state|State|राज्य|రాష్ట్రం
nearestLandmark|Nearest landmark|निकटतम पहचान चिह्न|సమీప గుర్తు
mapUnavailable|Google Maps could not load. Check the API key and billing settings.|Google Maps लोड नहीं हो सका। API कुंजी और बिलिंग सेटिंग्स जाँचें।|Google Maps లోడ్ కాలేదు. API కీ, బిల్లింగ్ సెట్టింగ్‌లను తనిఖీ చేయండి.
quickCapture|Quick capture|त्वरित फ़ोटो|త్వరిత ఫోటో
autoCapturing|Quick capture snapping…|त्वरित फ़ोटो ली जा रही है…|త్వరిత ఫోటో తీస్తోంది…
tapToCapture|Tap video or press Space to snap|फ़ोटो के लिए वीडियो पर टैप करें या Space दबाएँ|ఫోటో కోసం వీడియోపై ట్యాప్ చేయండి లేదా Space నొక్కండి
uploadingPhoto|Fast-uploading photo…|फ़ोटो तेज़ी से अपलोड हो रही है…|ఫోటో వేగంగా అప్‌లోడ్ అవుతోంది…
photoUploaded|Photo uploaded & ready|फ़ोटो अपलोड और तैयार है|ఫోటో అప్‌లోడ్ అయి సిద్ధంగా ఉంది
orContinueWith|or|या|లేదా
googleSignIn|Sign in with Google|Google से साइन इन करें|Googleతో సైన్ ఇన్ చేయండి
googleSignUp|Sign up with Google|Google से साइन अप करें|Googleతో సైన్ అప్ చేయండి
googleNotConfigured|Google sign-in is not set up yet. Use email below.|Google साइन इन अभी उपलब्ध नहीं है। ईमेल का उपयोग करें।|Google లాగిన్ ఇంకా సెటప్ కాలేదు. ఇమెయిల్ వాడండి.
googleUnavailable|Google could not load.|Google लोड नहीं हुआ।|Google లోడ్ కాలేదు.
forgotPassword|Forgot password?|पासवर्ड भूल गए?|పాస్‌వర్డ్ మర్చిపోయారా?
resetInfo|Enter your citizen account email to receive an OTP.|OTP के लिए अपने नागरिक खाते का ईमेल दर्ज करें।|OTP కోసం మీ పౌర ఖాతా ఇమెయిల్ నమోదు చేయండి.
sendOtp|Send OTP|OTP भेजें|OTP పంపండి
checkEmail|Check your email|अपना ईमेल देखें|మీ ఇమెయిల్ చూడండి
otpInfo|If this email has an active citizen account, you’ll receive a six-digit OTP valid for 10 minutes.|सक्रिय नागरिक खाते पर छह अंकों का OTP आएगा जो 10 मिनट तक मान्य है।|ఈ ఇమెయిల్‌తో యాక్టివ్ పౌర ఖాతా ఉంటే ఆరు అంకెల OTP వస్తుంది. గడువు 10 నిమిషాలు.
otpLabel|Six-digit OTP|छह अंकों का OTP|ఆరు అంకెల OTP
verifyOtp|Verify OTP|OTP सत्यापित करें|OTP ధృవీకరించండి
resendOtp|Resend OTP|OTP फिर भेजें|OTP మళ్లీ పంపండి
requestOtp|Request a new OTP|नया OTP माँगें|కొత్త OTP కోరండి
changeEmail|Change email|ईमेल बदलें|ఇమెయిల్ మార్చండి
badOtp|Invalid or expired OTP. Try again or request a new one.|OTP गलत है या समय समाप्त हो गया है।|OTP తప్పుగా ఉంది లేదా గడువు ముగిసింది. మళ్లీ ప్రయత్నించండి.
mailUnavailable|Reset emails are temporarily unavailable. Try again later.|अभी ईमेल उपलब्ध नहीं है। बाद में कोशिश करें।|ప్రస్తుతం OTP పంపలేము. కాసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.
resetPassword|Reset password|पासवर्ड रीसेट करें|పాస్‌వర్డ్ రీసెట్ చేయండి
resetRule|Use at least 8 characters and at most 72 bytes.|कम से कम 8 अक्षर और अधिकतम 72 बाइट रखें।|కనీసం 8 అక్షరాలు, గరిష్ఠంగా 72 బైట్లు వాడండి.
resetExpired|Reset expired. Request a new OTP.|नया OTP माँगें।|గడువు ముగిసింది. కొత్త OTP కోరండి.
signInAgain|Sign in with your new CivicFix password.|नए पासवर्ड से साइन इन करें।|కొత్త CivicFix పాస్‌వర్డ్‌తో లాగిన్ అవ్వండి.
googleOnlyCitizen|Google Sign-In is available for citizens only.|Google साइन इन केवल नागरिकों के लिए उपलब्ध है।|Google సైన్ ఇన్ పౌరులకు మాత్రమే అందుబాటులో ఉంది.
googleFailed|Google Sign-In failed. Please try again.|Google साइन इन विफल रहा। कृपया फिर से प्रयास करें।|Google సైన్ ఇన్ విఫలమైంది. దయచేసి మళ్లీ ప్రయత్నించండి.
changeTempPassword|Change temporary password|अस्थायी पासवर्ड बदलें|తాత్కాలिक పాస్‌వర్డ్ మార్చండి
tempPasswordInfo|First login or password reset detected. Set a new private password to open your dashboard.|पहला लॉगिन या पासवर्ड रीसेट: अपना डैशबोर्ड खोलने के लिए नया निजी पासवर्ड सेट करें।|మొదటి లాగిన్ లేదా పాస్‌వర్డ్ రీసెట్: మీ డాష్‌బోర్డ్‌కు వెళ్లడానికి కొత్త పాస్‌వర్డ్ సెట్ చేయండి.
currentPassword|Current / temporary password|वर्तमान / अस्थायी पासवर्ड|ప్రస్తుత / తాత్కాలिक పాస్‌వర్డ్
newPassword|New password|नया पासवर्ड|కొత్త పాస్‌వర్డ్
confirmNewPassword|Confirm new password|नया पासवर्ड फिर लिखें|కొత్త పాస్‌వర్డ్ నిర్ధారించండి
updatePassword|Update password & continue|पासवर्ड बदलें और आगे बढ़ें|పాస్‌వర్డ్ మార్చి కొనసాగండి
passwordSameError|New password must differ from the temporary password.|नया पासवर्ड अस्थायी पासवर्ड से अलग होना चाहिए।|కొత్త పాస్‌వర్డ్ తాత్కాలिक పాస్‌వర్డ్ కంటే భిన్నంగా ఉండాలి.
passwordUpdated|Password updated successfully.|पासवर्ड सफलतापूर्वक बदल दिया गया।|పాస్‌వర్డ్ విజయవంతంగా మార్చబడింది.
changePasswordTitle|Change password|पासवर्ड बदलें|పాస్‌వర్డ్ మార్చండి
Verified|Approved|स्वीकृत|ఆమోదించబడింది
Approved|Approved|स्वीकृत|ఆమోదించబడింది
Pending Verification|Pending Verification|सत्यापन लंबित|ధృవీకరణ పెండింగ్‌లో ఉంది
Rejected|Rejected|अस्वीकृत|తిరస్కరించబడింది
requiredWorkerType|Required worker type|आवश्यक कर्मचारी प्रकार|అవసరమైన కార్మికుడి రకం
rejectionReason|Rejection reason|अस्वीकृति का कारण|తిరస్కరణ కారణం
complaintProgress|Real-time complaint status|रीयल-टाइम शिकायत स्थिति|రియల్-టైమ్ ఫిర్యాదు స్థితి
verifyComplaint|Verify complaint|शिकायत सत्यापित करें|ఫిర్యాదును నిర్ధారించండి
rejectComplaint|Reject complaint|शिकायत अस्वीकार करें|ఫిర్యాదును తిరస్కరించండి
verifyOrReject|Inspect, Verify / Reject|जाँच, सत्यापन / अस्वीकृति|పరిశీలించి నిర్ధారించండి / తిరస్కరించండి
availableInWard|Available in complaint ward|वार्ड में उपलब्ध|వార్డులో అందుబాటులో ఉన్నవారు
otherWards|Other wards (cross-ward)|अन्य वार्ड|ఇతర వార్డులు
crossWardOverride|Allow cross-ward assignment|अन्य वार्ड असाइनमेंट की अनुमति दें|ఇతర వార్డు కేటాయింపును అనుమతించండి
assignedWorker|Assigned worker|नियुक्त कर्मचारी|కేటాయించిన కార్మికుడు
emailSignin|or sign in with email|या ईमेल से साइन इन करें|లేదా ఇమెయిల్‌తో లాగిన్ అవ్వండి
emailSignup|or sign up with email|या ईमेल से खाता बनाएँ|లేదా ఇమెయిల్‌తో నమోదు చేసుకోండి
staffPortal|Staff portal|कर्मचारी पोर्टल|సిబ్బంది పోర్టల్
helpCentre|Help centre|सहायता केंद्र|సహాయ కేంద్రం
howWorks|How it works|यह कैसे काम करता है|ఎలా పనిచేస్తుంది?
publicTrackInfo|Enter your complaint ID, then sign in to see its progress.|अपनी शिकायत का आईडी डालें, फिर प्रगति देखने के लिए साइन इन करें।|మీ ఫిర్యాదు ఐడీ నమోదు చేసి, స్థితి చూడటానికి లాగిన్ అవ్వండి.
trackLogin|Sign in to track|देखने के लिए साइन इन करें|ట్రాక్ చేయడానికి లాగిన్ అవ్వండి
guideReport|Report the problem|समस्या दर्ज करें|సమస్యను నివేదించండి
guideReportBody|Choose a category, describe the issue and take a live photo at the location.|श्रेणी चुनें, समस्या लिखें और उसी जगह एक फ़ोटो खींचें।|వర్గాన్ని ఎంచుకుని, సమస్య వివరాలు రాసి, అక్కడే ఫోటో తీయండి.
guideTrack|Follow the repair|काम की प्रगति देखें|పని పురోగతి చూడండి
guideTrackBody|Keep your complaint ID. Open the timeline to see the review, assignment and repair updates.|शिकायत आईडी संभालें। समीक्षा से मरम्मत तक की जानकारी टाइमलाइन में देखें।|ఫిర్యాదు ఐడీ భద్రపరచండి. పరిశీలన, పని కేటాయింపు, మరమ్మతు వివరాలు టైమ్‌లైన్‌లో చూడండి.
guideVerify|Check the result|काम की पुष्टि करें|పని పూర్తయిందో చూడండి
guideVerifyBody|Compare the before and after photos. Confirm the repair or reopen the complaint if it still needs work.|पहले और बाद की फ़ोटो देखें। काम सही हो तो पुष्टि करें, नहीं तो शिकायत फिर से खोलें।|ముందు, తర్వాత ఫోటోలు పోల్చి చూడండి. పని పూర్తయితే నిర్ధారించండి. సమస్య ఉంటే ఫిర్యాదును మళ్లీ తెరవండి.
question_report|What can I report?|कौन सी समस्याएँ दर्ज कर सकते हैं?|ఏ సమస్యలను నివేదించవచ్చు?
answer_report|Report potholes, damaged lights, water leaks, garbage or other local issues. You’ll need camera and location access. This service is not for emergencies.|गड्ढे, टूटी लाइटें, पानी का रिसाव और कचरे जैसी समस्याएँ दर्ज करें। कैमरा और लोकेशन की अनुमति दें। यह आपातकालीन सेवा नहीं है।|రోడ్డు గుంతలు, వీధి దీపాలు, నీటి లీకేజీ, చెత్త వంటి సమస్యలను నివేదించవచ్చు. కెమెరా, లొకేషన్ అనుమతులు అవసరం. ఇది అత్యవసర సేవ కాదు.
question_track|Where is my complaint ID?|शिकायत आईडी कहाँ मिलेगी?|ఫిర్యాదు ఐడీ ఎక్కడ దొరుకుతుంది?
answer_track|It appears on the receipt after you submit. You can also sign in and find it under My complaints.|दर्ज करने के बाद रसीद पर आईडी दिखती है। इसे मेरी शिकायतें में भी देख सकते हैं।|నమోదు చేసిన తర్వాత రసీదులో ఐడీ కనిపిస్తుంది. లాగిన్ అయ్యాక నా ఫిర్యాదులు విభాగంలో కూడా ఉంటుంది.
question_privacy|Who can see my photo and location?|मेरी फ़ोटो और लोकेशन कौन देख सकता है?|నా ఫోటో, లొకేషన్ ఎవరు చూడగలరు?
answer_privacy|With privacy enabled, only you and authorised staff can see your photo and exact location. Avoid personal details in the title and description.|गोपनीयता चालू होने पर सिर्फ़ आप और अधिकृत कर्मचारी फ़ोटो और सही स्थान देख सकते हैं। विवरण में निजी जानकारी न दें।|గోప్యత ఆన్‌లో ఉంటే మీరు, అనుమతి ఉన్న సిబ్బంది మాత్రమే ఫోటో, కచ్చితమైన స్థానం చూడగలరు. వివరాల్లో వ్యక్తిగత సమాచారం రాయవద్దు.
question_reopen|What if a repair is incomplete?|मरम्मत अधूरी हो तो क्या करूँ?|మరమ్మతు పూర్తి కాకపోతే?
answer_reopen|Open a resolved complaint you submitted. Add feedback and select Reopen complaint so the team can review the problem.|अपनी हल की गई शिकायत खोलें। प्रतिक्रिया दें और शिकायत फिर से खोलने का विकल्प चुनें।|మీరు ఇచ్చిన పరిష్కారమైన ఫిర్యాదును తెరవండి. అభిప్రాయం రాసి ఫిర్యాదును మళ్లీ తెరవండి.
question_password|How do I recover my password?|पासवर्ड कैसे रीसेट करूँ?|పాస్‌వర్డ్ ఎలా మార్చుకోవాలి?
answer_password|Select Forgot password on citizen sign-in. Use the six-digit code from your email within ten minutes. Never share it with anyone.|नागरिक लॉगिन पर पासवर्ड भूल गए चुनें। ईमेल में मिला छह अंकों का कोड दस मिनट में डालें। किसी को कोड न बताएं।|పౌర లాగిన్ పేజీలో పాస్‌వర్డ్ మర్చిపోయారా ఎంచుకోండి. ఇమెయిల్‌లో వచ్చిన ఆరు అంకెల కోడ్ పది నిమిషాల్లో నమోదు చేయండి. కోడ్ ఎవరితోనూ పంచుకోవద్దు.
reportSearch|Search by ID, issue or place|आईडी, समस्या या जगह खोजें|ఐడీ, సమస్య లేదా ప్రాంతం వెతకండి
clearFilters|Clear filters|फ़िल्टर हटाएँ|ఫిల్టర్లు తొలగించండి
newest|Newest first|सबसे नए पहले|కొత్తవి ముందు
oldest|Oldest first|सबसे पुराने पहले|పాతవి ముందు
popular|Most supported|सबसे ज़्यादा समर्थन|ఎక్కువ మద్దతు
sortBy|Sort by|क्रम तय करें|వరుస క్రమం
pinReport|Pin complaint on this device|इस डिवाइस पर शिकायत पिन करें|ఈ పరికరంలో ఫిర్యాదును పిన్ చేయండి
unpinReport|Unpin complaint|शिकायत अनपिन करें|పిన్ తొలగించండి
pinned|Pinned|पिन किए गए|పిన్ చేసినవి
homeShort|Home|होम|హోమ్
mapShort|Map|नक्शा|మ్యాప్
reportShort|Report|शिकायत|ఫిర్యాదు
trackShort|Track|स्थिति|స్థితి
peopleShort|Community|समुदाय|సమాజం
jumpSearch|Search pages or enter a complaint ID|पेज खोजें या शिकायत आईडी डालें|పేజీ వెతకండి లేదా ఫిర్యాదు ఐడీ ఇవ్వండి
quickFind|Quick search|त्वरित खोज|త్వరిత శోధన
recentReports|Recent complaints|हाल की शिकायतें|ఇటీవలి ఫిర్యాదులు
copyId|Copy ID|आईडी कॉपी करें|ఐడీ కాపీ చేయండి
copiedId|Complaint ID copied|शिकायत आईडी कॉपी हो गई|ఫిర్యాదు ఐడీ కాపీ అయింది
saveQr|Save QR code|क्यूआर कोड सेव करें|QR కోడ్ సేవ్ చేయండి
qrHelp|Scan and sign in to track this complaint.|स्कैन करें और स्थिति देखने के लिए साइन इन करें।|ఫిర్యాదు స్థితి చూడటానికి స్కాన్ చేసి లాగిన్ అవ్వండి.
pinHint|Use the pin beside a complaint to keep it at the top on this device.|इस डिवाइस पर शिकायत सबसे ऊपर रखने के लिए उसके पास का पिन दबाएँ।|ఈ పరికరంలో ఫిర్యాదు పైన కనిపించడానికి పక్కన ఉన్న పిన్ నొక్కండి.
pinSessionOnly|Pins will only last until you leave this page.|इस पेज से जाने पर पिन हट जाएँगे।|ఈ పేజీ నుంచి వెళ్లగానే పిన్‌లు తొలగిపోతాయి.
noResults|No results. Try another search.|कोई परिणाम नहीं मिला। दोबारा खोजें।|ఫలితాలు లేవు. మరో పదంతో వెతకండి.
copyManually|Select the complaint ID and copy it manually.|शिकायत आईडी चुनकर कॉपी करें।|ఫిర్యాదు ఐడీని ఎంచుకుని కాపీ చేయండి.
checklist|Report checklist|शिकायत की जाँच सूची|ఫిర్యాదు చెక్‌లిస్ట్
confirmShort|Consent|सहमति|సమ్మతి
reviewPrivacy|Privacy and consent|गोपनीयता और सहमति|గోప్యత, సమ్మతి
nextTask|Next step|अगला चरण|తదుపరి దశ
titleHint|e.g. Streetlight out near the bus stop|जैसे, बस स्टॉप के पास स्ट्रीटलाइट बंद है|ఉదా. బస్ స్టాప్ దగ్గర వీధి దీపం వెలగడం లేదు
doneStep|Complete|पूरा हुआ|పూర్తయింది
rating|Rate the repair|मरम्मत का मूल्यांकन करें|పని నాణ్యతకు రేటింగ్ ఇవ్వండి
demoRecord|Demo|डेमो|డెమో
tilesError|Some map tiles could not load. Check your connection.|नक्शे के कुछ हिस्से लोड नहीं हुए। अपना इंटरनेट जाँचें।|మ్యాప్‌లోని కొన్ని భాగాలు లోడ్ కాలేదు. ఇంటర్నెట్ కనెక్షన్ చూడండి.
mapResults|Issues on map|नक्शे पर समस्याएँ|మ్యాప్‌లో సమస్యలు
officerTitle|Municipal officer dashboard|नगर अधिकारी डैशबोर्ड|పురపాలక అధికారి డ్యాష్‌బోర్డ్
workerTitle|Field assignments|फ़ील्ड कार्य|క్షేత్రస్థాయి పనులు
alertsUnread|Unread alerts|बिना पढ़ी सूचनाएँ|చదవని నోటిఫికేషన్లు
workAlerts|Assignment updates|काम की जानकारी|పనుల సమాచారం
activityAlerts|Municipal updates|नगरपालिका अपडेट|పురపాలక సమాచారం
csvExport|Export CSV|CSV डाउनलोड करें|CSV డౌన్‌లోడ్ చేయండి
pdfExport|Export PDF|PDF डाउनलोड करें|PDF డౌన్‌లోడ్ చేయండి
reportStats|City performance|शहर का प्रदर्शन|నగర పనితీరు
dataSource|Civic data · May include demonstration reports|नागरिक डेटा · डेमो शिकायतें शामिल हो सकती हैं|పౌర సమాచారం · డెమో ఫిర్యాదులు కూడా ఉండవచ్చు
avgHours|Average resolution time|औसत समाधान समय|సగటు పరిష్కార సమయం
caseCount|Complaints|शिकायतें|ఫిర్యాదులు
byCity|Complaints by city|शहर के अनुसार शिकायतें|నగరాల వారీగా ఫిర్యాదులు
byCategory|Issues by category|श्रेणी के अनुसार समस्याएँ|వర్గాల వారీగా సమస్యలు
beforeAfter|Before and after repairs|मरम्मत से पहले और बाद में|మరమ్మతుకు ముందు, తర్వాత
botIntro|How can I help? Ask about a local issue or enter a complaint ID to check its status.|मैं कैसे मदद करूँ? किसी स्थानीय समस्या के बारे में पूछें या स्थिति देखने के लिए शिकायत आईडी डालें।|ఎలా సహాయపడగలను? స్థానిక సమస్య గురించి అడగండి లేదా ఫిర్యాదు ఐడీతో స్థితి తెలుసుకోండి.
botPothole|How do I report a pothole?|सड़क पर गड्ढे की शिकायत कैसे करूँ?|రోడ్డు గుంతల ఫిర్యాదు ఎలా చేయాలి?
botWater|Who fixes water leaks?|पानी का रिसाव कौन ठीक करता है?|నీటి లీకేజీని ఎవరు సరిచేస్తారు?
botSafety|Monsoon flood safety tips|बाढ़ से बचाव के उपाय|వరదల్లో భద్రతా సూచనలు
botAsk|Ask a question or enter an ID|सवाल पूछें या आईडी डालें|ప్రశ్న అడగండి లేదా ఐడీ ఇవ్వండి
botSend|Send|भेजें|పంపండి
photoUnavailable|Photo unavailable|फ़ोटो उपलब्ध नहीं है|ఫోటో అందుబాటులో లేదు
loadingPhoto|Loading photo…|फ़ोटो लोड हो रही है…|ఫోటో లోడ్ అవుతోంది…
beforeRepair|Before|पहले|ముందు
afterRepair|After|बाद में|తర్వాత
areaUpdates|Neighbourhood updates|आस-पड़ोस की खबरें|మా ప్రాంతం అప్‌డేట్లు
areaHint|Choose a city or ward to see new reports and repairs here.|नई शिकायतें और मरम्मत देखने के लिए शहर या वार्ड चुनें।|ఈ పేజీలో కొత్త ఫిర్యాదులు, మరమ్మతులు చూడటానికి నగరం లేదా వార్డు ఎంచుకోండి.
chooseArea|Choose area|क्षेत्र चुनें|ప్రాంతం ఎంచుకోండి
changeArea|Change area|क्षेत्र बदलें|ప్రాంతం మార్చండి
saveArea|Follow this area|यह क्षेत्र सेव करें|ఈ ప్రాంతాన్ని అనుసరించండి
forgetArea|Stop following|हटाएँ|అనుసరించడం ఆపండి
areaDevice|Saved for your account on this device. No GPS needed.|इस डिवाइस पर आपके खाते के लिए सेव होगा। GPS की ज़रूरत नहीं है।|ఈ పరికరంలో మీ ఖాతా కోసం సేవ్ అవుతుంది. GPS అవసరం లేదు.
allWards|All wards|सभी वार्ड|అన్ని వార్డులు
noAreas|No areas are available yet.|अभी कोई क्षेत्र उपलब्ध नहीं है।|ప్రస్తుతం ప్రాంతాలు అందుబాటులో లేవు.
changesSince|Updated since last review|पिछली बार के बाद बदलाव|చివరిసారి చూసిన తర్వాత మార్పులు
markSeen|Mark updates as seen|देखा हुआ चिह्नित करें|చూసినట్లు గుర్తించండి
recentChanges|Latest updates|ताज़ा अपडेट|తాజా అప్‌డేట్లు
areaCount|Published issues|प्रकाशित शिकायतें|ప్రచురించిన ఫిర్యాదులు
storageError|This browser couldn't save your selection.|ब्राउज़र आपकी पसंद सेव नहीं कर सका।|బ్రౌజర్ మీ ఎంపికను సేవ్ చేయలేకపోయింది.
nearRange|Search radius|खोज का दायरा|వెతికే పరిధి
nearestIssues|Nearest issues|सबसे नज़दीकी समस्याएँ|దగ్గర్లోని సమస్యలు
approxDistance|Approximate distance|अनुमानित दूरी|సుమారు దూరం
rangeHint|Up to 40 nearby reports, nearest first. Distances are approximate.|पास की अधिकतम 40 शिकायतें, नज़दीकी पहले। दूरी अनुमानित है।|దగ్గర్లోని 40 ఫిర్యాదుల వరకు దూరం ప్రకారం చూపిస్తాం. దూరం సుమారుగా ఉంటుంది.
locateTip|Use your location to see nearby reports by distance.|आसपास की शिकायतें दूरी के आधार पर देखने के लिए स्थान साझा करें।|దూరం ప్రకారం దగ్గర్లోని ఫిర్యాదులు చూడటానికి లొకేషన్ అనుమతించండి.
mapFocus|Show on map|नक्शे पर दिखाएँ|మ్యాప్‌లో చూపండి
shareTracking|Share tracking link|स्थिति का लिंक साझा करें|ట్రాకింగ్ లింక్ పంచుకోండి
linkCopied|Tracking link copied|लिंक कॉपी हो गया|ట్రాకింగ్ లింక్ కాపీ అయింది
approxLocation|Approximate area|अनुमानित स्थान|సుమారు ప్రదేశం
serviceSettings|Sign-in and email services|साइन इन और ईमेल सेवाएँ|సైన్ ఇన్, ఇమెయిల్ సేవలు
mailPurpose|Welcome emails and password recovery|स्वागत ईमेल और पासवर्ड रिकवरी|స్వాగత ఇమెయిల్, పాస్‌వర్డ్ రికవరీ
configured|Configured|सेट है|సెటప్ అయింది
notConfigured|Setup needed|सेटअप चाहिए|సెటప్ అవసరం
mailNeeded|Set a Resend API key and verified sender or SMTP credentials on the API server. Keep secrets out of this page.|API सर्वर पर Resend API कुंजी और सत्यापित प्रेषक या SMTP विवरण सेट करें। इस पेज पर गोपनीय विवरण न डालें।|API సర్వర్‌లో Resend API కీ, ధృవీకరించిన పంపినవారి చిరునామా లేదా SMTP వివరాలు పెట్టండి. ఈ పేజీలో రహస్య వివరాలు నమోదు చేయవద్దు.
serviceCheckNote|These indicators check server settings only. Email delivery depends on the provider.|ये संकेत सिर्फ़ सर्वर की सेटिंग बताते हैं। डिलीवरी ईमेल सेवा पर निर्भर है।|ఇవి సర్వర్ సెట్టింగ్‌లను మాత్రమే చూపిస్తాయి. మెయిల్ డెలివరీ సేవా సంస్థపై ఆధారపడి ఉంటుంది.
noCheck|Not assessed|जाँच नहीं हुई|తనిఖీ కాలేదు
photoCheck|Photo check|फ़ोटो की जाँच|ఫోటో తనిఖీ
caseStatus|Status|स्थिति|స్థితి
`;
export const strings = {};
for (const line of source.trim().split('\n')) {
  const [key,en,hi,te] = line.split('|');
  strings[key] = { en, hi, te };
}
