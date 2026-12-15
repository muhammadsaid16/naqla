# نقلة لأندرويد

افتح مجلد `android` في Android Studio. هذا تطبيق محلي بـ Java وAndroid WebView، وليس رابطًا يفتح الموقع البعيد. الدروس والمواقف والخطوط والقطع ومحرك Stockfish 19 lite وشبكة NNUE المضمّنة محفوظة داخل APK. الروابط الخارجية فقط تُفتح في متصفح الجهاز.

## البناء

- JDK 17 أو 21، Android SDK 36، Build Tools 35 أو أحدث.
- Gradle Wrapper 8.14.3 وAndroid Gradle Plugin 8.13.0 مثبتان، AndroidX WebKit 1.14.0 وActivity 1.11.0.
- Android 8 / API 26 أو أحدث، مع Android System WebView حديث. ملف WASM أحادي الخيط، ولا يحتاج NDK أو خدمة تحليل.
- تنزيل أدوات Gradle/SDK واعتماديات البناء لأول مرة يحتاج إنترنت. تشغيل التطبيق المثبت لا يحتاجه.

من جذر مشروع الويب لتحديث المحتوى:

```sh
npm ci
npm run build
npm run android:sync
```

ثم من هذا المجلد:

```sh
./gradlew assembleDebug
```

ملف Debug في `app/build/outputs/apk/debug/app-debug.apk`. ملف مشروع Android Studio القابل للتنزيل يتضمن `app/src/main/assets/site` جاهزًا؛ يمكن بناؤه دون بناء الويب مجددًا. ملفات المحتوى المولدة لا تحفظ في Git، ولذلك يحتاج checkout المصدر إلى `android:sync` مرة أولى.

## إصدار موقّع

`npm run android:release` من جذر المشروع يبني Release وDebug، يتحقق من توقيع Release، ثم يجهّز APK وأرشيف المشروع وحزمة Stockfish ZIP وبيانات البصمات في `public/downloads`. أعد `npm run build` لنسخ التنزيلات إلى استضافة الويب.

يقرأ Gradle ملفًا خاصًا من المتغير `NAQLAH_SIGNING_PROPERTIES` أو من `~/.local/share/naqlah/signing/release.properties`، بصيغة:

```properties
storeFile=/absolute/path/to/your-release.jks
storePassword=YOUR_PRIVATE_PASSWORD
keyAlias=naqlah
keyPassword=YOUR_PRIVATE_PASSWORD
```

القيم أعلاه مثال وليست مفاتيح حقيقية. لإنشاء مفتاح جديد لأول إصدار فقط: `NAQLAH_CREATE_SIGNING_KEY=1 npm run android:release`. لا تستبدل مفتاح إصدار سبق توزيعه، واحتفظ بنسخة آمنة من المجلد الخاص. لا تدخل المفاتيح أو كلمات السر في Git أو ZIP. لم يُنشر التطبيق على Google Play.

## الأوفلاين والبيانات

- ملف الإصدار يحتوي على المحرك كاملًا؛ لا تنزيل NNUE منفصل مطلوب، ولا نموذج محادثة أو API.
- يمكن فتح التطبيق لأول مرة في وضع الطيران. من «التطبيق والتعلم أوفلاين» يمكن إجراء بحث فعلي لفحص المحرك.
- التقدم والمباراة في localStorage داخل مساحة التطبيق، منفصلين عن سجل متصفح الموقع. حذف التطبيق أو بياناته يفقد السجل المحلي.
- تصدير JSON وPGN يستخدم نافذة حفظ الملفات الرسمية، والاستيراد يستخدم مدير الملفات. لا أذونات للوصول الشامل إلى الملفات أو الميكروفون أو الكاميرا. التصدير ينتظر اختيار المكان؛ إلغاء الحفظ لا يكتب ملفًا.
- الجسر الأصلي محصور في أصل `https://appassets.androidplatform.net` والإطار الرئيسي، ويقبل نص JSON/PGN فقط. الطلبات المفقودة لا ترجع إلى شبكة خارجية، وملفات WASM تُقدم بالنوع الصحيح.
- احتفظ بنسخة تقدم من «بياناتك وخصوصيتك» قبل إزالة التطبيق. التحديث بنفس package ID ونفس مفتاح التوقيع يحتفظ بالبيانات المعتادة لأندرويد.

مصدر المحرك المطابق: https://github.com/nmrugg/stockfish.js/tree/v19.0.2 تحت GPLv3. صفحة المصادر والترخيص الكامل متاحتان من داخل التطبيق دون إنترنت.


## فحص وضع الطيران

على محاكي منفصل، بعد بناء Debug:

```sh
npx playwright install android
node scripts/test-android.mjs --fresh
```

السكربت يستهدف `emulator-5554` افتراضيًا، أو الرقم المحدد في `NAQLAH_ANDROID_SERIAL`. خيار `--fresh` يمسح بيانات تطبيق نقلة وملفي التصدير الخاصين بالتجربة على الجهاز المختار. لا تستخدمه على سجل تريد الاحتفاظ به. يختبر تشغيلًا أوليًا في وضع الطيران، المحرك والافتتاحيات والاختبار العملي، الاستكمال، وحفظ PGN وJSON واستيراد JSON بمدير الملفات. النتائج والصور في `artifacts/` المحلية، ولا تدخل في ملفات التوزيع.
