# بوابة إصدار الواجهة

المرحلة15، 2026-12-05. ملفات النشر تعتمد frontend-release-checks.yml عبر needs؛ الفحوص تفشل افتراضيًا عند High/Critical أو خطأ registry. PR إلىmain بلا أسرار نشر. المراجع الخارجية مثبتة إلىSHA.

أزيل @iconify/tools بعد إثبات عدم استعماله في المصدر؛ build-icons يستعمل @iconify/utils. أزيلت78حزمة محلية معه. انخفض قياس npm من33حزمة متأثرة إلى11:2High و9Moderate و0Critical. High يمثل تنبيهZodواحدًا معparent؛ قرار الوصول المقيد موثق في [NPM_AUDIT_DECISIONS.md](NPM_AUDIT_DECISIONS.md)، وينتهي2027-01-04. لا يدعى audit نظيفًا أو patch للـbundled Zod. تغير المصدر أو الآباء أو النسخ أو التنبيهات يفشل البوابة؛ Moderate يبقى ظاهرًا وفق السياسة السابقة.

نجحت253حالةVitest و4اختباراتdependency security و8اختباراتلبوابةaudit. أضيف onnxruntime-web1.21.0 كاعتماد صريح يطابق peer contract للمكتبة ونفس الإصدار الذي كان فيlockالسابق؛ legacy-peer-deps كان قد أسقط peer أثناء حذف الحزمة غير المستعملة. لا externalization لإخفاء خطأ build ولا حذف لميزة إزالة الخلفية.

لا تعادل هذه الفحوص تنفيذActions أو نشر الموقع. الإنتاج والاختبار القديم ما زالا يستخدمان rsync المباشر؛ تحويلهما الذري لم يفعّل.

staging يرفض تعديل release موجود، ويتحقق من الرابط المهيأ وrevision والصحة، ويحتفظ بـprevious. switch-release.sh مشترك منطقيًا مع API ونسخته مطابقة بايتًا؛ يرسل قبل frontend-staging.sh في stream SSH. اختبار release-switch.test.sh يستخدم مجلدًا مؤقتًا مملوكًا، ويثبت النجاح والرجوع والرفض. تحتفظ الواجهة بالأصول القديمة للصفحات المفتوحة؛ لا تنظيف تلقائي للإصدارات.

SSH/SCP/Rsync تستخدم known_hosts صريحًا وStrictHostKeyChecking=yes. لا يكتسب trust من ssh-keyscan وحده. fingerprint المستقل وحصة الحساب ومدير queue للباك إند ما زالت بيانات تشغيل مطلوبة؛ لم تتغير أسرار أو بيانات إنتاج ولم تشغل Actions يدويًا.
