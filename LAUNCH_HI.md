# StoryWallah को लाइव कैसे करें

## अभी कौन सा लिंक खोलें

| काम | पता | स्थिति |
| --- | --- | --- |
| मोबाइल या कंप्यूटर पर साइट देखना | [Public preview](https://storywallah-preview.vercel.app) | कोई भी लिंक खोल सकता है। अभी sample stories, search और audio के लिए है। |
| अकाउंट और Admin की टेस्टिंग | [Protected staging](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app) | Vercel team का login चाहिए। Supabase server key सेट है। Auth URLs और पहले Owner का setup पूरा है। |
| ग्राहकों के लिए साइट | `https://storywallah.vercel.app` | Production के लिए रखा है। पहले deployment को cancel किया गया था। |

Public preview को [इस read-only deployment](https://vercel.com/arya-s-projects-fb726185/storywallah/9P9azTALzD6T1te7QkiwNS2xcb3j) पर रखा गया है। केवल `storywallah-preview.vercel.app` पर Vercel login की छूट है। [Vercel की इस सेटिंग](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/deployment-protection-exceptions) का असर उस पते पर आगे होने वाले deployments पर भी रहेगा। इस पते को किसी private build पर लगाने से पहले इसकी छूट हटाएँ। Staging में सिर्फ़ test data रखें। यह staging database से प्रकाशित stories पढ़ता है, इसलिए staging में गोपनीय सामग्री publish न करें।

## Staging setup

1. **यह चरण पूरा है। केवल key बदलते समय दोहराएँ।** [Supabase staging की API Keys](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/settings/api-keys) खोलें। Project का नाम `storywallah-staging` जाँचें। नई Secret key बनाएँ। [Vercel Environment Variables](https://vercel.com/arya-s-projects-fb726185/storywallah/settings/environment-variables) में नाम `SUPABASE_SERVICE_ROLE_KEY` और value में वही `sb_secret_…` key डालें। **Preview → Sensitive** चुनें। `main` से अगला staging build deploy करने से पहले [Preview settings](ENVIRONMENT_SETUP.md#connect-the-staging-app) जाँचें। यह key केवल protected staging के लिए है। Production और Development चुने हुए न हों। इसे चैट, Git या screenshot में साझा न करें।
2. [Supabase URL Configuration](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/auth/url-configuration) में नीचे दिए पते भरें। Vercel पर इस branch का `SITE_URL` सेट किया गया है। Login और confirmation link एक ही browser में इसी host पर खोलें।

**Site URL**

```text
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app
```

**Redirect URLs** में दोनों अलग-अलग जोड़ें।

```text
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/auth/callback
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/auth/callback?**
```

Protected staging पर नया build लगा दिया गया है। Login और registration forms खुले हैं। Cart और library API की जाँच पास हुई। पहले Owner का email verification और sign-in पूरा है। Recovery और uploads की जाँच बाकी है। Public preview अलग रखें। [Google login setup](ENVIRONMENT_SETUP.md#google-sign-in-on-staging) के बाद Owner की वही verified Gmail चुनें और Admin खोलकर देखें।

## असली ग्राहकों से पहले

| आपको क्या तैयार करना है | किससे पुष्टि होगी |
| --- | --- |
| [Supabase](https://supabase.com/dashboard) में अलग खाली `storywallah-production` project, बेहतर होगा Mumbai में। खर्च दिखे तो पहले budget तय करें। | Operator सही project पर 12 migrations, RLS, private storage, backup और restore जाँचेगा। Staging पर migrations दोबारा न चलाएँ। Demo seed production में न लगाएँ। |
| [Vercel](https://vercel.com/arya-s-projects-fb726185/storywallah) पर commercial use की अनुमति वाला plan। [Hobby की शर्तें](https://vercel.com/legal/terms) देखें। | Production के लिए नया Supabase URL, publishable key और server key। `SITE_URL=https://storywallah.vercel.app`। Auth में भी यही origin और ऊपर वाले callback paths रखें। अपनी वेबसाइट का अलग domain अभी वैकल्पिक है। |
| [Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp) के लिए verified sender, SMTP host, port और login provider में तैयार करें। | किसी बाहरी test email पर signup और password reset मिलें। Default SMTP केवल team addresses के लिए है। App notifications के लिए Resend अलग विकल्प है। Google login भी वैकल्पिक है। |
| [Razorpay Dashboard](https://dashboard.razorpay.com/) में merchant KYC, settlement account, product eligibility, Test Mode keys और webhook secret। | [Payment setup](PAYMENT_SETUP.md) के अनुसार staging में capture, failure, duplicate event और refund जाँचें। Live credentials अलग रखें। |
| [BotFather](https://t.me/BotFather) में अलग test bot, दो test users और दो private test channels। Bot को invite/approve और restrict/remove की admin permission दें। | [Telegram setup](TELEGRAM_SETUP.md) में link, join, दूसरे user को रोकना, expiry पर removal और renewal के बाद दोबारा entry जाँचें। Telegram के अंदर digital बिक्री पर [Stars के नियम](https://core.telegram.org/bots/payments-stars) लागू होते हैं। Website checkout से channel delivery की अनुमति पहले जाँचें। |
| अपना नाम या व्यवसाय, support email, कहानियों के अधिकार, artwork, audio, कीमतें और access अवधि तैयार करें। | Admin में आठ [business pages](ADMIN_USER_GUIDE.md) जाँचकर प्रकाशित करें। हर plan को सही verified channel और episode range से जोड़ें। |

## Operator की जाँच

- [Environment reference](ENVIRONMENT_SETUP.md) में सभी variables हैं। Production के लिए नए, अलग `AUTH_SECRET`, `HEALTH_CHECK_SECRET` और `TELEGRAM_WORKER_SECRET` रखें। `ALLOW_DEMO_CATALOG=false`, `ALLOW_READ_ONLY_PREVIEW=false` और `RAZORPAY_MODE=disabled` से शुरू करें। Test keys Production में न लगाएँ।
- Provider के लिए अलग स्थिर HTTPS staging endpoint चाहिए जहाँ Vercel login पर redirect न हो। Public catalog और protected branch दोनों अभी webhook के लिए अनुपयुक्त हैं। वहीं पहले [Razorpay](https://razorpay.com/docs/webhooks/validate-test/) के लिए `/api/webhooks/razorpay` और [Telegram](https://core.telegram.org/bots/api#setwebhook) के लिए `/api/webhooks/telegram` जाँचें। Production में इन paths के आगे production origin लगाएँ।
- [Scheduler और monitoring](DEPLOYMENT_GUIDE.md#scheduling-and-monitoring) में Vault और Cron से authenticated `/api/telegram/worker` चलाएँ। पहले एक manual run और फिर नियमित heartbeat जाँचें। दो scheduler एक साथ न रखें। `/api/health` बिना secret 401 और सही secret के साथ स्वस्थ सेवा पर 204 लौटाए। Alerts और rollback जाँचें।
- `npm run check:runtime` और [पूरी टेस्ट प्रक्रिया](LAUNCH_CHECKLIST.md) पूरी करें। Test payment से invitation, expiry और renewal तक प्रमाण मिलने और owner की अनुमति के बाद ही `RAZORPAY_LIVE_APPROVED`, `TELEGRAM_SALES_REVIEWED`, `LAUNCH_APPROVED` बदलें। सुरक्षित environment में `npm run check:config` चलाकर Production के अपने variables के साथ नया build बनाएँ।
