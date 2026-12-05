# تبعيات الواجهة وحدود المصادقة

Node22.13+ من السلسلة22 أو24+ مطلوب لأن pdfjs-dist لا يدعمNode20؛ ملفات بناءGitHub تستعمل22، وVite7 يبقى محرك بناء التطبيق. تحدث شجرة HTTP وCSS وأدوات الاختبار من lock؛ لا ترقية قسرية شاملة إلى majors غير مختبرة. vitest وcoverage-v84.1.12 متوافقان، ولا يلزم npm11 عالميًا؛ استعمل مؤقتًا لإعادة الحل حين فشل npm10 بخطأ Arborist edgesOut. التثبيت النهائي من lock اختبر بـnpm10.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run test:dependencies
npm test -- --reporter=dot tests/unit/api-origin.test.js
npm run build
npm audit --package-lock-only --ignore-scripts
```

prebuild يشغل مولد الأيقونات المحلي المراجع؛ تجاهل scripts عند التثبيت لا يعني حذف خطوة البناء. لا تستخدم node_modules مشتركة أو junction عند تعديل الحزم. dist وauto-imports المولدة وملفات البيئة لا تدخل commit هذه المرحلة.

## عقد HTTP

يقبل العميل المصادق المسارات النسبية والعناوين المطلقة على origin خادم API المعتمد فقط. يرفض URL أو baseURL لجهة أخرى قبل إضافة Authorization ومعرفات الشركة والفرع، بما فيها protocol-relative وعناوين backslash وبيانات الدخول المضمنة. الخطأ ERR_UNTRUSTED_API_ORIGIN لا يعكس العنوان أو السر. لا تغير أسماء endpoints أو payload أو سلوك طلبات الخادم المعتمد؛ تبقى FormData دون Content-Type يدوي، وwithCredentials=false. العملاء المخصصون للتنزيل وتقارير الأخطاء يبنون المسار من المعرف ولا يتبعون URL من سجل API.

npm run test:dependencies يستعمل خوادم loopback وبيانات مصطنعة لاختبار multipart والتحويل وحدود الرد وVite filesystem وPostCSS previous maps. اختبارات المتصفح تحاكي API ولا تختبر خادم بث أو خدمات فعلية. Echo plugin الحالي لا ينشئ اتصالًا في bootstrap؛ تحديث Echo وإزالة Socket.IO peer لا يفعّلان ميزة البث المعطلة.

## حدود تغطية التنبيهات

غياب التنبيهات المستهدفة لا يعني خلو كل frontend dependency من التنبيهات. تحفظ نتيجة audit النهائية والمجموعات الباقية في سجل التدقيق الخاص؛ لا تحذف حزمة مستخدمة أو تغير معالجة الصور أو مولدات المكونات لمجرد إنقاص العدد. تنبيهات أخرى تحتاج ترقية majors أو تتعلق بمسارات مختلفة تبقى أعمالًا مستقلة، ولا تعتبر معطلة بلا تتبع مصدر.

يحفظ التراجع زوج manifest/lock المتوافق ثم يعاد npm ci والبناء والاختبارات؛ لا تعدل بيانات أو إعدادات تشغيل أو تعِد نسخة متأثرة بوصفها آمنة. نجاح Git لا يثبت نشرًا؛ طوبقت نسخةNode في ملفي بناءprod/test إلى22؛ لم تشغل أو تتابع Actions من الجلسة.

مراجع رسمية: [Vite7](https://v7.vite.dev/guide/migration.html)، [Axios security](https://github.com/axios/axios/security/advisories/GHSA-jr5f-v2jv-69x6)، [PostCSS security](https://github.com/postcss/postcss/security/advisories/GHSA-fxqj-rqcc-2cmp)، [npm update](https://docs.npmjs.com/cli/v10/commands/npm-update/).


نتيجة الفحص بتاريخ2026-12-04: الشجرة الكاملة للواجهة14عقدة متأثرة بحسب npm audit، منها5High و9Moderate و0Critical (كانت42:2Critical/24High/16Moderate). اختفت جميع تنبيهات Axios وVite وWebSocket والحزم التسع لسلسلة CSS المستهدفة. الباقي: @iconify/tools وextract-zip وtar؛ @imgly/background-removal وzod؛ @vue/test-utils وeditorconfig وjs-beautify؛ ومجموعات glob/minimatch/unplugin-auto-import/unplugin-vue-components/vite-plugin-pwa/workbox-build. ليست14ثغرة إنتاج مستقلة، ولم يفحص مسار كل منها بما يكفي لإعلان عدم الوصول. لا يوصى تلقائيًا بالـdowngrade الذي يقترحه audit؛ معالجة هذه الآباء منفصلة وتتطلب اختبارات الصور والمولدات وPWA. يعاد التقييم عند التغيير أو قبل2027-01-04، ولا يعد هذا إعفاءً أمنيًا دائمًا.


## تحديث المرحلة15 —2026-12-05

راجع docs/RELEASE_SAFETY.md للحالة الحالية. في الواجهة أزيل اعتماد iconify/tools غير المستخدم، وصار onnxruntime-web1.21.0 صريحًا. يبقى تنبيهZod الحالي بقرار وصول ضيق مؤرخ ومختبر في docs/NPM_AUDIT_DECISIONS.md، ولا يصنف audit كأنه صفر. لا تمديد آلي للاستثناء ولا تجاهل لحزم كاملة. في الباك إند لا استثناءaudit، وComposer وnpm بلا تنبيهات عند الفحص النهائي.
