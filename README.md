# ER — مكتبة المذاكرة

تطبيق ويب (PWA) عربي RTL لمكتبة مذاكرة: مواد، وكل مادة فيها ٤ أقسام.
بيتنشر على GitHub Pages: https://emadelgzery746-max.github.io/er/

## البنية
ملفات static بحتة — مفيش build step ولا bundler.

```
index.html          صفحة الدخول والهيكل
app.js              التطبيق كله (واجهة + منطق + إدارة محتوى)
supabase.js         طبقة السحابة (قراءة/كتابة + auth + storage)
styles.css          التصميم (dark افتراضي)
sw.js               service worker (offline + كاش)
version.json        رقم النسخة اللي التطبيق بيقارن بيه
manifest.json       بيانات PWA
icon.js / seed.js / fonts/ / icons/
vendor/             supabase-js و pdf.js (محتاجين offline)
.nojekyll
```

## النشر
1. عدّل الملفات هنا.
2. ارفع ٣ أرقام مع بعض كل مرة:
   - `APP_VERSION` في أول `app.js`
   - `CACHE = 'er-study-vNNN'` في `sw.js`
   - `version` في `version.json`
3. ادفع على فرع `main`. GitHub Pages بيبني تلقائيًا (١–٥ دقايق).
4. تأكد إن `https://emadelgzery746-max.github.io/er/version.json` بقى فيه الرقم الجديد.

لو المستخدم فاتح التطبيق، هيظهرله شريط «في تحديث جديد» — لازم يدوس عليه، أو يقفل التطبيق ويفتحه.

## البيانات (Supabase)
- المشروع: `https://wwpytwukctcqjlzpsjao.supabase.co`
- المفتاح العام (publishable) موجود في `supabase.js` — ده مش سر.
- Bucket الملفات: `er-files` (private). مسار كل ملف: `<userId>/<itemId>-<fileName>`، ولازم `items.file_path` يساوي المسار ده بالحرف، وإلا العارض بيقول «مش قادر أعرض الملف».

### الجداول
| جدول | أهم الأعمدة |
|---|---|
| `subjects` | id, name, icon, color, position, visibility |
| `items` | id, subject_id, section, kind, title, body, url, file_path, file_name, file_size, mime, file_kind, position, visibility |
| `quizzes` | id, item_id, title |
| `questions` | id, quiz_id, position, type (`mcq`/`tf`), text, answer, explain |
| `choices` | id, question_id, position, text |
| `profiles` | id, display_name, role (`admin`/`viewer`), status (`active`/`removed`), last_seen |
| `progress` | user_id, item_id, watched, completed, position_seconds |
| `exam_attempts` | user_id, item_id, score, total, percent |
| `notices`, `admin_actions` | إشعارات وسجل إجراءات الأدمن |

### قواعد المحتوى المهمة
- **أسماء الأقسام ثابتة ومينفعش تتغير:** `lectures` شرح المحاضرات · `summaries` الملخصات · `basma` البصمجة · `exams` الأسئلة.
- `items.body`:
  - `part:<lectureItemId>` = العنصر ده تابع لمحاضرة معينة (بيفيد الامتحانات وأجزاء الشرح).
  - `sub:basma` = العنصر ده في التاب الداخلي «مفتاح البصمة» جوه الملخصات.
- `items.visibility`: `private` = الأدمن بس · `public` = كل الطلبة. المادة نفسها ليها visibility مستقلة، والعنصر مش بيبان غير لو هو والمادة الاتنين public.
- `questions.answer`: للـ`mcq` رقم الاختيار الصح (0-based) كـstring · للـ`tf` `true`/`false`.
- الامتحانات: كل امتحان = `items` (kind=exam) + صف في `quizzes` + صفوف `questions` + صفوف `choices`.
  - امتحان جزء = `body='part:<lectureId>'` · امتحان شامل = `body` فاضي.
  - بنك الأسئلة = عنصر في قسم `homework`.

## الأدوار
- `profiles.role = 'admin'` يشوف ويعدّل كل حاجة (فيه أدمن واحد: emadelgzery746@gmail.com).
- `viewer` يشوف العام بس، ومفيش أي أزرار تعديل.
- الأدمن يقدر يبدّل «وضع العرض» لأدمن/طالب من الإعدادات — الوضع ده محلي على الجهاز.

## حاجات وقعنا فيها قبل كده (خد بالك)
1. **حد ١٠٠٠ صف في Supabase:** أي `select` من غير pagination بيرجع أول ١٠٠٠ صف بس. `supabase.js` بيستخدم `fetchAllRows()` عشان ينزّل الصفحات كلها. لو ضفت جدول كبير جديد، استخدمها.
2. **كاش الـservice worker:** أي تعديل مش هيبان غير لما `CACHE` و `version.json` يتغيّروا.
3. **مسار الملف لازم يطابق التخزين بالحرف** (شوف فوق).
4. **النص العربي في PDF:** طبقة النص بتبوّظ الأرقام العربية والأرقام المقلوبة واللام-ألف — أي استخراج نص محتاج تنضيف.
