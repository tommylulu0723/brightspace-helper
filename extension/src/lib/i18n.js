// 中英双语：界面代码照常写中文，切到 English 时由这里把显示出来的文字翻译掉。
// 好处是不用改动每一处界面代码；新加的文字只要在下面的词典里补一行。
//   - 整句：['中文', 'English']
//   - 带变量：用 {} 占位，英文里用 {0} {1}… 指定顺序（不写序号就按顺序）
//   - 变量本身也会再翻译一次（比如"3 分钟前"嵌在"已同步 · 3 分钟前"里）
// 插件、手机网页共用这一个文件（服务器从 /lib/i18n.js 提供）。

let lang = 'zh';
const CJK = /[㐀-鿿！-～、-】]/;

export function getLang() { return lang; }
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
}
/** 浏览器 / 系统语言是中文就用中文，否则英文 */
export function guessLang(uiLang) {
  return /^zh/i.test(uiLang || (typeof navigator !== 'undefined' ? navigator.language : '') || '') ? 'zh' : 'en';
}

const D = [
  // ---------- 通用 ----------
  ['课程助手', 'Course Helper'],
  ['确定', 'OK'], ['取消', 'Cancel'], ['保存', 'Save'], ['已保存', 'Saved'], ['打开', 'Open'], ['下载', 'Download'],
  ['添加', 'Add'], ['移除', 'Remove'], ['重试', 'Retry'], ['收起', 'Collapse'], ['管理', 'Manage'], ['设置', 'Settings'],
  ['搜索', 'Search'], ['同步', 'Sync'], ['全部', 'All'], ['全', 'All'], ['新', 'New'], ['链接', 'Link'], ['文件', 'File'],
  ['讲义', 'Lecture'], ['置顶', 'Pinned'], ['有评语', 'Has feedback'], ['管理员', 'Admin'], ['同学', 'there'],
  ['查看详情', 'View details'], ['登录 / 注册', 'Log in / Sign up'], ['去登录', 'Log in'], ['登录', 'Log in'], ['注册', 'Sign up'],
  ['退出登录', 'Log out'], ['退出', 'Log out'], ['邮箱', 'Email'], ['密码', 'Password'], ['密码（至少 8 位）', 'Password (at least 8 characters)'],
  ['邀请码', 'Invite code'], ['找管理员要，例如 ABCD-2345', 'Ask the admin, e.g. ABCD-2345'], ['找管理员要', 'Ask the admin'],
  ['显示', 'Show'], ['隐藏', 'Hide'], ['显示密码', 'Show password'],
  ['语言', 'Language'], ['语言 / Language', 'Language'],

  // ---------- 时间 ----------
  ['今天 {}', 'Today {}'], ['明天 {}', 'Tomorrow {}'], ['昨天 {}', 'Yesterday {}'],
  ['今天', 'Today'], ['明天', 'Tomorrow'], ['昨天', 'Yesterday'],
  ['{} 分钟', '{} min'], ['{} 小时', '{} h'], ['{} 天', '{} days'], ['提前 {} 天 {} 小时', '{0} d {1} h early'], ['迟交 {} 天 {} 小时', '{0} d {1} h late'], ['逾期 {} 天 {} 小时', '{0} d {1} h overdue'],
  ['按时交的作业里，一般提前 {} 天 {} 小时 交（中位数）。', 'When on time, you typically submit {0} d {1} h before the deadline (median).'],
  ['{} 天 {} 小时', '{0} d {1} h'],
  ['记录', 'History'], ['提交记录', 'Submission history'], ['提交历史', 'Submitted'], ['逾期未交', 'Overdue, not submitted'],
  ['所有课程：什么时候交的、有没有迟交、哪些过了截止时间还没交。', 'All courses: when you submitted, what was late, and what is past due and still missing.'],
  ['{}：什么时候交的、有没有迟交、哪些过了截止时间还没交。', '{}: when you submitted, what was late, and what is past due and still missing.'],
  ['同步一次后这里会显示你的提交记录。', 'Your submission history shows up here after the first sync.'],
  ['按时提交', 'On time'], ['迟交', 'Late'], ['按时率', 'On-time rate'], ['提交习惯', 'Your habits'],
  ['另有 {} 项没有提交时间（测验等），没算进去', '{} more without a submission time (quizzes etc.) are not counted'],
  ['按时交的作业里，一般提前 {} 交（中位数）。', 'When on time, you typically submit {} before the deadline (median).'],
  ['还没有带提交时间的记录。', 'No submissions with a timestamp yet.'],
  ['提前 3 天以上', '3+ days early'], ['提前 1–3 天', '1–3 days early'], ['最后一天', 'Last day'], ['最后 3 小时', 'Last 3 hours'],
  ['截止 {}', 'Due {}'], ['逾期 {}', '{} overdue'], ['提前 {}', '{} early'], ['迟交 {}', '{} late'], ['{} 提交', 'Submitted {}'],
  ['其实已经交了 / 不用交了', 'Already handed in, or not needed'],
  ['没有逾期未交的', 'Nothing overdue'], ['过了截止时间、确认还没交的事项会列在这里。', 'Items past their deadline that are confirmed not submitted are listed here.'],
  ['还没有提交记录', 'No submissions yet'], ['交了作业后，下一次同步就会出现在这里。', 'After you submit something, it appears here on the next sync.'],
  ['显示全部 {} 项', 'Show all {}'], ['{} 年 {} 月', '{1}/{0}'],
  ['提交时间来自 Brightspace 的作业箱；测验和手动标记完成的没有准确时间。记录从你装上课程助手开始累积，再早的只能看到最近两周的。', 'Submission times come from Brightspace assignment folders; quizzes and items you marked done have no exact time. History builds up from when you installed Course Helper — before that, only the last two weeks are visible.'],
  ['还剩 {}', '{} left'], ['已过 {}', '{} ago'],
  ['{} 分钟前', '{} min ago'], ['{} 小时前', '{} h ago'], ['{} 天前', '{} days ago'],
  ['从未同步', 'Never synced'], ['从未', 'Never'], ['刚刚', 'just now'],
  ['周日', 'Sun'], ['周一', 'Mon'], ['周二', 'Tue'], ['周三', 'Wed'], ['周四', 'Thu'], ['周五', 'Fri'], ['周六', 'Sat'],
  ['{} 月 {} 日 {} · {}', '{0}/{1} {2} · {3}'], ['{} 月 {} 日 {}', '{0}/{1} {2}'],
  ['夜深了', 'Late night,'], ['早上好', 'Good morning,'], ['下午好', 'Good afternoon,'], ['晚上好', 'Good evening,'],

  // ---------- 类型 / 分组 ----------
  ['作业', 'Assignment'], ['测验', 'Quiz'], ['考试', 'Exam'], ['讨论', 'Discussion'], ['日程', 'Event'], ['其他', 'Other'],
  ['已逾期 · 确认未提交', 'Overdue · not submitted'], ['7 天内', 'Next 7 days'], ['之后', 'Later'],
  ['已截止 · 无法确认是否提交', 'Past due · status unknown'], ['最近已完成', 'Recently done'],
  ['公告', 'Announcement'], ['新课件', 'New file'], ['课件更新', 'File updated'], ['截止时间改动', 'Due date changed'],
  ['新作业', 'New assignment'], ['出分了', 'Graded'], ['成绩变动', 'Grade changed'], ['期末成绩', 'Final grade'],
  ['课件', 'Files'], ['截止时间', 'Deadlines'], ['成绩', 'Grades'], ['动态', 'Updates'], ['课件库', 'Files'],

  // ---------- 今日计划 ----------
  ['今天考试 · {}', 'Exam today · {}'], ['{} 天后考试，开始复习', 'Exam in {} days — start reviewing'],
  ['明天考试，最后复习', 'Exam tomorrow — final review'], ['{} 小时内截止', 'Due within {} h'],
  ['今天 {} 截止', 'Due today {}'], ['明天 {} 截止', 'Due tomorrow {}'], ['{} 天后截止', 'Due in {} days'],
  ['已逾期，尽快补交', 'Overdue — submit'],
  ['{} · 今日计划', '{} · Today\'s plan'], ['今日计划', 'Today\'s plan'], ['今天先做这 {} 件事', 'Do these {} first today'],
  ['今日计划 · {} 件', 'Today\'s plan · {}'], ['今日计划 · {} 件事', 'Today\'s plan · {} tasks'],
  ['接下来 3 天没有截止事项{}。可以提前看看"之后"的作业，或者休息一下。', 'Nothing due in the next 3 days{}. Get ahead on "Later" items, or take a break.'],
  ['。可以提前看看"之后"的作业，或者休息一下。', '. Get ahead on "Later" items, or take a break.'],
  ['这几天没有要赶的', 'Nothing urgent these days'], ['件待办', 'to do'],
  ['截止前 3 天开始出现，考试提前 7 天；越急、越重要的越靠前（考试 > 作业 > 讨论）。', 'Items appear 3 days before they\'re due (exams 7 days); the more urgent and important, the higher (exam > assignment > discussion).'],
  ['还有 {} 件，全部展开', 'Show {} more'], ['还有 {} 件，在完整汇总里', '{} more in the dashboard'], ['标记完成：{}', 'Mark done: {}'], ['标记完成', 'Mark done'],

  // ---------- 弹窗 popup ----------
  ['立即同步', 'Sync now'], ['打开完整汇总', 'Open dashboard'], ['已同步 · {}', 'Synced · {}'], ['同步失败：{}', 'Sync failed: {}'],
  ['正在同步…', 'Syncing…'], ['尚未同步', 'Not synced yet'], ['Brightspace 没登录或登录已过期。', 'Not logged in to Brightspace, or the session expired.'],
  ['已逾期', 'Overdue'], ['48 小时内', 'Within 48 h'], ['未完成', 'Open'], ['接下来', 'Up next'],
  ['正在第一次同步…', 'Running the first sync…'], ['还没有数据，先登录 Brightspace 再同步。', 'No data yet. Log in to Brightspace, then sync.'],
  ['没有待办，休息一下。', 'Nothing to do — take a break.'],
  ['{} 条新动态：公告、新课件、截止时间改动、出分 →', '{} new updates: announcements, files, due-date changes, grades →'],
  ['检测到更新 {}（当前 {}）', 'Update available: {0} (current {1})'], ['正在更新…', 'Updating…'], ['立即更新', 'Update now'], ['稍后', 'Later'],
  ['请先登录课程助手', 'Please log in to Course Helper'], ['只有注册并通过 Brightspace 姓名校验的同学才能使用。', 'Only students who sign up and pass the Brightspace name check can use it.'],
  ['还差一步：登录 Brightspace', 'One more step: log in to Brightspace'], ['课程助手要核对一下 Brightspace 上的姓名。', 'Course Helper needs to check your name on Brightspace.'],
  ['正在核对姓名…', 'Checking your name…'], ['稍等几秒。', 'Just a few seconds.'], ['姓名和 Brightspace 不一致', 'Name doesn\'t match Brightspace'],
  ['请联系管理员。', 'Please contact the admin.'], ['这个 Brightspace 账号已经被绑定', 'This Brightspace account is already linked'],
  ['请用之前注册的账号登录，或联系管理员。', 'Log in with the account you registered before, or contact the admin.'],

  // ---------- 后台通知 ----------
  ['检测到更新：课程助手 {}', 'Update available: Course Helper {}'], ['当前 {}，点"立即更新"几秒钟就好', 'You\'re on {}. Click "Update now" — it takes a few seconds'],
  ['✓ 已更新到 {}', '✓ Updated to {}'], ['点这里看更新了什么', 'Click to see what\'s new'], ['有新版本 {}', 'New version {}'],
  ['{} 项 48 小时内到期或已逾期', '{} due within 48 h or overdue'], ['{} 条新动态', '{} new updates'], ['课程助手：{}', 'Course Helper: {}'],
  ['Brightspace 有 {} 条新动态', '{} new updates on Brightspace'], ['Brightspace 有新动态', 'New update on Brightspace'],
  ['\n……还有 {} 条', '\n…and {} more'], ['\n……还有 {} 件', '\n…and {} more'], ['24 小时内到期', 'Due within 24 hours'],
  ['Brightspace 登录已过期', 'Brightspace session expired'], ['点这里打开 Brightspace 重新登录，登录后会自动继续同步。', 'Click to log in to Brightspace again; syncing resumes automatically.'],
  ['课程助手：请先登录', 'Course Helper: please log in'], ['课程助手：需要完成 Brightspace 姓名校验', 'Course Helper: Brightspace name check needed'],
  ['课程助手：Brightspace 登录已过期，点开重新登录', 'Course Helper: Brightspace session expired — click to log in'],
  ['账号已被管理员停用', 'Your account was disabled by the admin'], ['登录已过期，请重新登录', 'Session expired, please log in again'],
  ['还没通过 Brightspace 姓名校验', 'Brightspace name check not passed yet'], ['电脑没联网，联网后会自动继续同步', 'You\'re offline; syncing resumes when you\'re back online'],
  ['需要登录 Brightspace', 'Brightspace login required'], ['Brightspace 返回 {}：{}', 'Brightspace returned {0}: {1}'],

  // ---------- 动态 ----------
  ['{}新公告《{}》', '{0}New announcement "{1}"'], ['{}新课件《{}》', '{0}New file "{1}"'], ['{}课件更新《{}》', '{0}File updated "{1}"'],
  ['{}{} 截止时间改到 {}', '{0}{1} due date moved to {2}'], ['{}新{}《{}》，{} 截止', '{0}New {1} "{2}", due {3}'],
  ['{}{} 出分了{}', '{0}{1} graded{2}'], ['{}{} 成绩改为 {}', '{0}{1} grade changed to {2}'],
  ['新上传 · {}', 'Uploaded · {}'], ['文件更新了 · {}', 'File updated · {}'], ['截止时间从 {} 改到 {}', 'Due date moved from {0} to {1}'],
  ['新{} · {} 截止', 'New {0} · due {1}'], ['出分了：{}', 'Graded: {}'], ['成绩从 {} 改为 {}', 'Grade changed from {0} to {1}'],
  ['{} · 最近的公告、新课件、截止时间改动和出分{}', '{0} · recent announcements, new files, due-date changes and grades{1}'],
  ['最近的公告、新课件、截止时间改动和出分{}', 'Recent announcements, new files, due-date changes and grades{}'],
  ['{} 条', '{}'], ['{} 个附件', '{} attachments'], ['最近 {}', 'Last {}'], ['展开全文', 'Read more'],
  ['同步一次后这里会显示各门课的公告和变化。', 'After a sync, announcements and changes for each course show up here.'],
  ['暂时没有动态', 'No updates yet'], ['最近 45 天各门课都没有公告。之后有新课件、截止时间改动、出分也会出现在这里。', 'No announcements in the last 45 days. New files, due-date changes and grades will show up here too.'],
  ['插件会在每次同步时对比，发现变化就记在这里并提醒你。', 'Each sync is compared with the last one; changes are listed here and you get notified.'],
  ['（无标题）', '(untitled)'],

  // ---------- 汇总页 ----------
  ['视图', 'Views'], ['搜索…', 'Search…'], ['从 Brightspace 同步', 'Sync from Brightspace'], ['账号与设置', 'Account & settings'],
  ['课程', 'Courses'], ['按类型筛选', 'Filter by type'], ['我的课程', 'My courses'], ['导出到日历', 'Export to calendar'],
  ['7 天内到期', 'Due in 7 days'], ['确认逾期', 'Overdue'], ['待你确认', 'Needs your check'], ['隐藏已完成', 'Hide done'],
  ['只看讲义', 'Lectures only'], ['重新读取课件', 'Reload files'], ['课程管理、通知和账号', 'Courses, notifications and account'],
  ['{} 分钟前同步', 'Synced {} min ago'], ['{} 小时前同步', 'Synced {} h ago'], ['{} 天前同步', 'Synced {} days ago'], ['刚刚同步', 'Synced just now'], ['{} · 设置', '{} · Settings'], ['检测到更新：{} → {}', 'Update available: {0} → {1}'],
  ['移除课程：{}', 'Remove course: {}'], ['移除「{}」？', 'Remove "{}"?'], ['已移除 {}', 'Removed {}'], ['全部 {} 门课', 'All {} courses'],
  ['{} 项', '{} items'], ['下载 {} 个文件？', 'Download {} files?'], ['会保存到 下载/Brightspace/{}/', 'They\'ll be saved to Downloads/Brightspace/{}/'],
  ['开始下载 {} 个文件 → 下载/Brightspace/{}/', 'Downloading {0} files → Downloads/Brightspace/{1}/'],
  ['{} 个下载成功，{} 个失败（可能需要先登录 Brightspace）', '{0} downloaded, {1} failed (you may need to log in to Brightspace first)'],
  ['{} 门课 · {} 个文件 · 点课程查看章节', '{0} courses · {1} files · click a course to see modules'],
  ['最近更新：{}（{}）', 'Last updated: {0} ({1})'], ['讲义（{}）', 'Lectures ({})'], ['全部（{}）', 'All ({})'],
  ['{} 个文件 · {} 份讲义{}', '{0} files · {1} lectures{2}'], [' · {}读取', ' · read {}'], ['{}读取', 'read {}'],
  ['下载全部讲义（{}）', 'Download all lectures ({})'], ['下载全部（{}）', 'Download all ({})'], ['更新于 {}', 'Updated {}'],
  ['在 Brightspace 打开：{}', 'Open in Brightspace: {}'], ['下载：{}', 'Download: {}'],
  ['期末成绩：{}', 'Final grade: {}'], ['{} 项已出分{}', '{0} graded{1}'], [' · {} 项已出分', ' · {} graded'], ['{} 出分', 'graded {}'],
  ['已导出 {} 项，打开文件即可导入日历', 'Exported {} items — open the file to add them to your calendar'],
  ['搜索课件…', 'Search files…'], ['搜索公告、动态…', 'Search updates…'], ['搜索作业、测验…', 'Search assignments, quizzes…'],
  ['重新登录', 'Log in again'], ['设置与登录', 'Settings & login'],
  ['Brightspace 还没登录或登录已过期，暂时同步不了。登录后会自动继续。', 'Not logged in to Brightspace (or the session expired), so syncing is paused. It resumes after you log in.'],
  ['打开 Brightspace 登录', 'Log in to Brightspace'], ['全部课程', 'All courses'], ['移除这门课', 'Remove this course'],
  ['不再同步这门课的截止时间和课件。之后可以在 设置 → 课程管理 里加回来。', 'Its deadlines and files will no longer sync. You can add it back in Settings → Courses.'],
  ['还没有数据', 'No data yet'], ['通常十几秒就好。', 'Usually takes a few seconds.'], ['先在浏览器里登录 Brightspace，然后点"同步"。', 'Log in to Brightspace in this browser, then click "Sync".'],
  ['这里没有待办', 'Nothing to do here'], ['换个筛选条件，或者休息一下。', 'Try another filter, or take a break.'],
  ['Brightspace 上确认没有提交记录', 'Brightspace shows no submission'], ['插件查不到这些的提交状态。交了的话点左边圆圈标记一下', 'Submission status isn\'t available for these. If you submitted, tick the circle on the left'],
  ['手动标记完成', 'Marked done'], ['已提交', 'Submitted'], ['已完成', 'Done'], ['待确认', 'Unconfirmed'], ['标为未完成', 'Mark as not done'],
  ['没有可以下载的文件', 'Nothing to download'], ['开始下载', 'Download'],
  ['登录 Brightspace 并同步后，这里会按课程和章节列出所有课件。', 'After you log in to Brightspace and sync, all course files are listed here by course and module.'],
  ['个文件', 'files'], ['份讲义', 'lectures'], ['个链接', 'links'], ['还没读到课件', 'No files yet'], ['查看章节', 'View modules'],
  ['还没读到这门课的课件，点"重新读取课件"试试', 'No files for this course yet — try "Reload files"'],
  ['没有符合条件的课件', 'No matching files'], ['暂无课件', 'No files'], ['关掉"只看讲义"可以看到全部文件。', 'Turn off "Lectures only" to see all files.'],
  ['老师可能还没上传，或者课件放在别的地方（比如 Google Drive 链接）。', 'The instructor may not have uploaded anything yet, or files live elsewhere (e.g. a Google Drive link).'],
  ['下载本章', 'Download module'],
  ['同步一次后这里会显示各门课的成绩。', 'After a sync, grades for each course show up here.'], ['还没读取成绩', 'Grades not loaded yet'],
  ['点右上角"同步"，这一版开始会顺便读取成绩。', 'Click "Sync" at the top right to load grades.'],
  ['期末成绩（老师已公布）', 'Final grade (released)'], ['已出分项目的得分率', 'Score on graded items'], ['还没有出分', 'Nothing graded yet'],
  ['项已出分', 'graded'], ['"得分率"是把已出分项目的分数直接加总算的，没算各项权重，只作参考；以 Brightspace 成绩册为准。', '"Score" is a simple sum of graded items without weights — for reference only; Brightspace\'s gradebook is authoritative.'],
  ['最近出分', 'Recently graded'], ['还没有出分的项目。', 'No graded items yet.'], ['在 Brightspace 打开成绩册', 'Open gradebook in Brightspace'],
  ['这门课还没有出分', 'Nothing graded in this course yet'], ['老师发布成绩后，下一次同步就会出现在这里，并提醒你。', 'Once grades are released, they\'ll show up here after the next sync and you\'ll be notified.'],
  ['得分率', 'Score'], ['{} 项已出分 · 得分率 {}%（未算权重，仅供参考）', '{0} graded · score {1}% (unweighted, for reference)'],
  ['没有未来的待办可以导出', 'No upcoming items to export'], ['诊断信息已复制，直接粘贴给我就行', 'Diagnostics copied — paste them to the developer'],
  ['复制失败，请再点一次', 'Copy failed, please try again'], ['正在重新读取所有课程的课件…', 'Reloading files for all courses…'],
  ['未命名', 'Untitled'], ['未命名章节', 'Untitled module'],

  // ---------- 登录门禁 ----------
  ['已登录 {} ·', 'Logged in as {} ·'], ['欢迎回来，{}', 'Welcome back, {}'],
  ['你的 Brightspace 显示的是：{} {}。英文名、拼写和顺序都要一样，不一致的话注册后也无法使用。', 'Your Brightspace shows: {0} {1}. Spelling and order must match exactly, otherwise your account can\'t be used.'],
  ['注册成功，正在和 Brightspace 核对姓名…', 'Signed up! Checking your name against Brightspace…'],
  ['你好 {}！课程助手要读一下 Brightspace 上你的姓名，确认和注册的（{}）一致。', 'Hi {0}! Course Helper needs to read your name on Brightspace to confirm it matches the one you registered ({1}).'],
  ['Brightspace 上的姓名：{} {}', 'Name on Brightspace: {0} {1}'],
  ['⚠ 姓名必须和 Brightspace 上完全一致', '⚠ Your name must match Brightspace exactly'],
  ['包括英文名、拼写和顺序。插件会自动核对，不一致的话注册后也无法使用。', 'Including spelling and order. It\'s checked automatically — if it doesn\'t match, the account can\'t be used.'],
  ['截止提醒会发到这个邮箱（截止前 24 小时和 3 小时），也用它登录。', 'Deadline reminders go to this email (24 h and 3 h before), and you log in with it.'],
  ['First name 和 Last name 都要填', 'Please fill in both first and last name'],
  ['正在注册…', 'Signing up…'], ['正在登录…', 'Logging in…'], ['注册课程助手', 'Sign up for Course Helper'], ['登录课程助手', 'Log in to Course Helper'],
  ['注册后用 Brightspace 核对一次姓名就能用了。', 'After signing up, your name is checked once against Brightspace and you\'re ready to go.'],
  ['只有登录并通过 Brightspace 姓名校验的同学才能使用。', 'Only students who log in and pass the Brightspace name check can use it.'],
  ['登录或注册', 'Log in or sign up'], ['正在读取…', 'Reading…'], ['重新检查', 'Check again'],
  ['Brightspace 还没登录或登录已过期，点下面的按钮去登录，登录完回来点"重新检查"。', 'You\'re not logged in to Brightspace (or the session expired). Log in with the button below, then come back and click "Check again".'],
  ['正在读取 Brightspace…如果一直没反应，先确认 Brightspace 已经登录。', 'Reading Brightspace… If nothing happens, make sure you\'re logged in to Brightspace.'],
  ['连不上服务器时会一直停在这里，检查一下网络再点重新检查。', 'If the server can\'t be reached it stays here — check your network and click "Check again".'],
  ['这个 Brightspace 账号已经被绑定了', 'This Brightspace account is already linked'],
  ['每个 Brightspace 账号只能绑定一个课程助手账号。如果之前用别的邮箱注册过，请用那个邮箱登录；如果不是你注册的，请联系管理员。', 'Each Brightspace account can be linked to only one Course Helper account. If you signed up with another email before, log in with that one; otherwise contact the admin.'],
  ['Brightspace 账号不对', 'Wrong Brightspace account'],
  ['现在 Chrome 里登录的 Brightspace 账号，和你课程助手账号绑定的不是同一个人。请换回你自己的 Brightspace 账号登录。', 'The Brightspace account logged in to Chrome isn\'t the one linked to your Course Helper account. Please log in with your own Brightspace account.'],
  ['课程助手只给本人使用：注册时填的姓名必须和 Brightspace 上的一模一样。', 'Course Helper is for the account owner only: the name you registered must match Brightspace exactly.'],
  ['注册的姓名', 'Registered name'], ['Brightspace 上的姓名', 'Name on Brightspace'],
  ['如果是拼写不同但确实是你本人（比如英文名 / 中文拼音），请联系管理员在后台修改姓名或手动通过。', 'If it\'s really you with a different spelling (e.g. an English name vs. pinyin), ask the admin to fix your name or approve you manually.'],
  ['打开 Brightspace', 'Open Brightspace'],
  ['现在登录的 Brightspace 账号和绑定的不是同一个人', 'The Brightspace account logged in now isn\'t the linked one'],
  ['注册的姓名（{}）和 Brightspace 上的姓名（{}）不一致', 'Registered name ({0}) doesn\'t match the name on Brightspace ({1})'],
  ['这个 Brightspace 账号已经绑定了另一个课程助手账号', 'This Brightspace account is already linked to another Course Helper account'],
  ['请先在电脑上的课程助手插件里登录 Brightspace，完成姓名校验', 'Log in to Brightspace in the Course Helper extension on your computer to finish the name check'],
  ['邮箱或密码不对', 'Wrong email or password'], ['这个邮箱已经注册过了，直接登录就行', 'This email is already registered — just log in'],
  ['邮箱格式不对', 'Invalid email address'], ['密码至少 8 位', 'Password must be at least 8 characters'],
  ['请填写 First name 和 Last name（要和 Brightspace 上的一致）', 'Please fill in first and last name (matching Brightspace)'],
  ['需要邀请码，找管理员要一个', 'An invite code is required — ask the admin'], ['邀请码不对或已经用完了', 'Invalid or used-up invite code'],
  ['管理员暂时关闭了注册', 'Sign-up is closed by the admin'], ['尝试次数太多，过 15 分钟再试', 'Too many attempts, try again in 15 minutes'],
  ['连不上服务器，检查地址和网络', 'Can\'t reach the server — check the address and your network'],

  // ---------- 设置 ----------
  ['没保存上：{}', 'Not saved: {}'], ['发到 {}，没交的作业 / 测验才会提醒；电脑关机也照样发', 'Sent to {} — only for unsubmitted work; works even when your computer is off'],
  ['测试邮件已发到 {}，没收到就看看垃圾邮件', 'Test email sent to {} — check spam if you don\'t see it'],
  ['服务器：{} · {}', 'Server: {0} · {1}'], ['{} 云同步', 'cloud-synced {}'], ['还没云同步过', 'not cloud-synced yet'], ['云同步失败：{}', 'Cloud sync failed: {}'],
  ['连不上这个服务器：{}', 'Can\'t reach this server: {}'], ['已连接：{} v{}{}', 'Connected: {0} v{1}{2}'], ['注册成功，欢迎 {}', 'Signed up — welcome, {}'],
  ['已添加 {}，正在同步…', 'Added {}, syncing…'], ['共 {} 门 · 最多同步 25 门', '{} total · up to 25 synced'],
  ['上次同步 {}', 'Last sync {}'], ['{} 项截止', '{} deadlines'], ['请求 {} 次', '{} requests'], ['{} 条提示：{}', '{0} notes: {1}'],
  ['当前版本 {}', 'Version {}'], ['已通过 Brightspace 姓名校验', 'Brightspace name check passed'], ['姓名和 Brightspace 不一致', 'Name doesn\'t match Brightspace'],
  ['Brightspace 账号已被别人绑定', 'Brightspace account linked by someone else'], ['等待 Brightspace 姓名校验', 'Waiting for Brightspace name check'],
  ['Brightspace：{}（{}）', 'Brightspace: {0} ({1})'], ['Brightspace：{}', 'Brightspace: {}'],
  ['邮件提醒', 'Email reminders'], ['截止前 24 小时', '24 h before due'], ['截止前 3 小时', '3 h before due'], ['发一封测试邮件', 'Send a test email'],
  ['云同步完成', 'Cloud sync done'], ['立即云同步', 'Cloud sync now'], ['打开手机版', 'Open mobile web'], ['打开管理后台', 'Open admin panel'],
  ['修改密码', 'Change password'], ['退出登录？', 'Log out?'], ['退出后要重新登录才能继续使用课程助手。', 'You\'ll need to log in again to keep using Course Helper.'],
  ['本机的数据和设置会保留，只是不再云同步。', 'Local data and settings are kept; cloud sync stops.'], ['已退出登录', 'Logged out'],
  ['云同步的内容：截止事项、课程列表、课件目录、"标记完成"记录、课程设置。Brightspace 的登录信息不会上传。', 'Cloud sync covers deadlines, course list, file index, "done" marks and course settings. Your Brightspace login is never uploaded.'],
  ['这个服务器还没有人注册，第一个注册的人会成为管理员。', 'No one has signed up on this server yet — the first person becomes the admin.'],
  ['管理员关闭了注册。', 'The admin has closed sign-up.'], ['服务器地址', 'Server address'],
  ['First name（和 Brightspace 一致）', 'First name (as on Brightspace)'], ['Last name（和 Brightspace 一致）', 'Last name (as on Brightspace)'],
  ['注册并登录', 'Sign up and log in'], ['先填服务器地址', 'Enter the server address first'],
  ['登录后"标记完成"和课程设置会云同步，手机上也能看截止时间，还能收到截止提醒邮件。', 'Once logged in, "done" marks and course settings sync to the cloud, you can see deadlines on your phone, and you get reminder emails.'],
  ['只在本机用的话不需要登录，所有功能都能正常使用。部署了自己的服务器后，登录可以让"标记完成"和课程设置云同步，手机上也能看截止时间。', 'No login is needed for local use. With your own server, logging in syncs "done" marks and course settings, and shows deadlines on your phone.'],
  ['原密码（管理员重置过的话填临时密码）', 'Current password (or the temporary one from the admin)'], ['新密码（至少 8 位）', 'New password (at least 8 characters)'],
  ['密码已修改，其他设备已退出登录', 'Password changed; other devices were logged out'],
  ['第一次同步后这里会列出你在 Brightspace 上的所有课程。', 'After the first sync, all your Brightspace courses are listed here.'],
  ['搜索课程名或课号…', 'Search course name or code…'], ['搜索课程', 'Search courses'], ['正在同步', 'Syncing'],
  ['近期课程 · 未同步', 'Recent courses · not synced'],
  ['本学期 · 未同步', 'This term · not synced'], ['其他学期 / 其他', 'Other terms / other'], ['自动识别为本学期', 'Detected as this term'], ['你手动添加的', 'Added by you'],
  ['移除后不再同步这门课的截止时间和课件，侧边栏里也不显示。随时可以加回来。', 'Removing stops syncing its deadlines and files and hides it from the sidebar. You can add it back anytime.'],
  ['每天早上的今日计划', 'Morning plan'], ['8 点以后第一次同步时，告诉你今天先做哪几件', 'On the first sync after 8 am, tells you what to do first today'],
  ['快到期提醒', 'Due-soon alerts'], ['24 小时内到期的事项各提醒一次；Brightspace 登录过期时提醒重新登录', 'One alert per item due within 24 h; also tells you when your Brightspace login expires'],
  ['动态提醒', 'Update alerts'], ['新公告、新课件、课件更新、截止时间改动、新作业、出分', 'New announcements, files, file updates, due-date changes, new assignments, grades'],
  ['自动安装插件更新', 'Install updates automatically'], ['关闭时：检测到新版本先弹窗问你，点"立即更新"才更新', 'When off: you\'re asked first, and it updates when you click "Update now"'],
  ['通过已打开的 Brightspace 标签页同步', 'Synced via an open Brightspace tab'], ['复制诊断信息', 'Copy diagnostics'],
  ['某项状态不对时，点这个再粘贴给开发者，里面有每一项的判断依据。', 'If something looks wrong, copy this and send it to the developer — it explains how each item was judged.'],
  ['还没同步过', 'Never synced'], ['检测到更新后没反应时点这里', 'Click this if an update doesn\'t apply'], ['重新加载插件', 'Reload extension'],
  ['热更新：电脑每分钟从 GitHub 拉取新版本，插件发现后弹出"检测到更新"，点"立即更新"几秒钟就好，不用重新装。', 'Hot updates: your computer pulls new versions from GitHub automatically; when one arrives you\'ll see "Update available" — click "Update now" and it\'s done in seconds.'],
  ['课程管理', 'Courses'], ['移除不重要的课（比如社团、培训类"课程"），或者把没被自动识别的课加回来。改完会自动重新同步截止时间和课件。', 'Remove unimportant "courses" (clubs, trainings) or add back ones that weren\'t detected. Deadlines and files re-sync automatically.'],
  ['通知', 'Notifications'], ['账号与邮件提醒', 'Account & email reminders'], ['账号与云同步（可选）', 'Account & cloud sync (optional)'],
  ['诊断', 'Diagnostics'], ['更新日志', 'Changelog'], ['检测到更新', 'Update available'],
  ['界面语言，切换后立即生效；提醒邮件也会用这个语言。', 'Interface language — applies immediately; reminder emails use it too.'],

  // ---------- 手机网页 ----------
  ['NYU Brightspace 截止时间 · 今日计划 · 邮件提醒', 'NYU Brightspace deadlines · daily plan · email reminders'],
  ['欢迎回来', 'Welcome back'], ['创建账号', 'Create account'], ['例如 Alex', 'e.g. Alex'], ['例如 Chen', 'e.g. Chen'],
  ['姓名必须和 Brightspace 上完全一致', 'Your name must match Brightspace exactly'],
  ['包括英文名、拼写和顺序。插件会自动核对，不一致的话注册后也无法使用。', 'Including spelling and order. It\'s checked automatically — if it doesn\'t match, the account can\'t be used.'],
  ['截止提醒会发到这个邮箱（截止前 24 小时和 3 小时），登录也用它。', 'Deadline reminders go to this email (24 h and 3 h before); you also log in with it.'],
  ['还没有账号？', 'No account yet?'], ['立即注册', 'Sign up'], ['已经有账号了？', 'Already have an account?'],
  ['First name 和 Last name 都要填，并且和 Brightspace 上的一致', 'Fill in first and last name, exactly as on Brightspace'],
  ['注册成功，{}！{}', 'You\'re signed up, {0}! {1}'], ['你是第一个注册的，已经是管理员。', 'You\'re the first user, so you\'re the admin.'],
  ['最后一步：在电脑的 Chrome 里打开课程助手插件，用这个邮箱和密码登录。插件会读取 Brightspace 上的姓名核对，通过后这里就能看到你的截止时间。', 'Last step: open the Course Helper extension in Chrome on your computer and log in with this email and password. It checks your name on Brightspace; once it passes, your deadlines show up here.'],
  ['我已经在插件里登录了，刷新', 'I\'ve logged in on the extension — refresh'],
  ['{}，早上好', 'Good morning, {}'], ['{}，下午好', 'Good afternoon, {}'], ['{}，晚上好', 'Good evening, {}'], ['插件 {} 分钟前同步', 'Extension synced {} min ago'], ['插件 {} 小时前同步', 'Extension synced {} h ago'], ['插件 {} 天前同步', 'Extension synced {} days ago'], ['插件 刚刚同步', 'Extension synced just now'], ['电脑上的插件还没同步过', 'The extension on your computer hasn\'t synced yet'],
  ['还没有数据。在电脑的 Chrome 插件里登录同一个账号并同步一次，这里就能看到了。', 'No data yet. Log in to the same account in the Chrome extension on your computer and sync once.'],
  ['没有待办', 'Nothing to do'], ['先做这 {} 件', 'Do these {} first'], ['邮件提醒', 'Email reminders'], [' · 发到 {}', ' · sent to {}'],
  ['还不能使用', 'Not available yet'],
  ['在电脑的 Chrome 里打开课程助手插件，登录 Brightspace 后会自动核对姓名。核对通过后刷新这个页面。', 'Open the Course Helper extension in Chrome on your computer; after you log in to Brightspace your name is checked automatically. Refresh this page once it passes.'],
  ['iPhone / iPad：在 Safari 里点"分享"→"添加到主屏幕"，用起来就像 App。', 'iPhone / iPad: in Safari tap Share → "Add to Home Screen" to use it like an app.'],
  ['Android：Chrome 菜单 →"添加到主屏幕"。勾选完成会同步回电脑上的插件。', 'Android: Chrome menu → "Add to Home screen". Items you tick off sync back to the extension.'],
  ['没保存上：{}', 'Not saved: {}'],
  ['{}（{}）· {}', '{0} ({1}) · {2}'], ['• {}', '• {}'],
  [' · {} 条新的', ' · {} new'], ['{} 条新的', '{} new'],
  ['· {}', '· {}'],
  ['反馈 / 报告问题', 'Feedback / report a problem'], ['写一句话说说遇到了什么，开发者会在后台看到并尽快处理。', 'Tell us what happened in a sentence — the developer sees it right away.'],
  ['遇到问题', 'Problem'], ['功能建议', 'Idea'], ['发生了什么', 'What happened'],
  ['比如：Web Design 的 Quiz 3 我已经交了，还显示没交', 'e.g. I submitted Quiz 3 in Web Design but it still shows as not submitted'],
  ['你的邮箱（可选，方便回复你）', 'Your email (optional, so we can reply)'], ['附上诊断信息', 'Attach diagnostics'],
  ['· 课程名、截止事项和同步状态，不包含任何密码', '· course names, deadlines and sync status — never any passwords'],
  ['发送', 'Send'], ['正在发送…', 'Sending…'], ['先写一句话说说遇到了什么', 'Please describe what happened'],
  ['已发送，谢谢！处理后会在这里回复你', 'Sent — thanks! Replies show up here'], ['我之前的反馈', 'My previous feedback'],
  ['已收到', 'Received'], ['已处理', 'Resolved'], ['回复：', 'Reply: '], ['遇到问题？反馈', 'Having trouble? Send feedback'],
  ['遇到问题点"反馈"，写一句话就行，诊断信息会自动附上。', 'Click "Feedback" if something\'s wrong — one sentence is enough; diagnostics are attached automatically.'],
  ['重新看新手引导', 'Replay the tour'], ['一小时最多提交 10 条反馈，稍后再试', 'You can send up to 10 messages an hour — please try later'],
  ['写一句话说说遇到了什么问题', 'Please describe the problem'],
  ['所有课的截止时间都在这里', 'All your deadlines live here'],
  ['最上面是今日计划，告诉你今天先做哪几件；下面按"已逾期 / 今天 / 明天 / 7 天内"排好。', 'Today\'s plan at the top tells you what to do first; below, everything is sorted into Overdue / Today / Tomorrow / Next 7 days.'],
  ['交了就点圆圈勾掉', 'Tick the circle when you\'re done'],
  ['Brightspace 显示已提交的会自动打勾；查不到状态的（比如有些测验），交了之后自己点一下就行。', 'Items Brightspace shows as submitted are ticked automatically; for ones it can\'t tell (like some quizzes), tick them yourself.'],
  ['presentation、自己的 deadline 点这里添加', 'Add presentations and your own deadlines here'],
  ['Brightspace 上没有的事情也能加进来，会一起显示、提醒。遇到问题点右上角的 💬 反馈。', 'Things that aren\'t on Brightspace can go here too, with the same reminders. Having trouble? Click 💬 at the top right.'],
  ['跳过', 'Skip'], ['下一步', 'Next'], ['开始使用', 'Get started'],
  ['未来 7 天', 'Next 7 days'], ['{} 项待完成 · {}', '{0} to do · {1}'], ['接下来 7 天没有截止的事项。', 'Nothing due in the next 7 days.'],
  ['{}比较忙，提前安排一下。', '{} looks busy — plan ahead.'], ['最多的一天是{}（{} 项）。', 'Busiest day: {0} ({1}).'],
  ['现在最该做', 'Do this now'], ['复习讲义 · {} 份', 'Review lectures · {}'], ['这门课还没有读到讲义', 'No lecture files found for this course yet'], ['全部讲义 →', 'All lectures →'], ['打开课件库 →', 'Open files →'], ['考试倒计时', 'Exam countdown'], ['{} 场', '{} exams'], ['· 只显示最近 {} 场', '· showing the next {}'], ['往前', 'Previous'], ['往后', 'Next'], ['回到本周', 'This week'], ['回到本月', 'This month'], ['{} 月 {} 日 – {} 日', '{0}/{1} – {0}/{2}'], ['{} 月 {} 日 – {} 月 {} 日', '{0}/{1} – {2}/{3}'], ['这一周没有待完成的事项。', 'Nothing open this week.'], ['{} 项待完成', '{} open'], ['{} 项待完成 · {}扎堆', '{0} open · busy on {1}'], ['点某一天，下面会列出那天的事项。', 'Click a day to list its items below.'], ['这天没有截止的事项。', 'Nothing due this day.'], ['显示方式', 'View'], ['今日计划还有 {} 件 · 越急、越重要的越靠前', '{} more in today’s plan · most urgent and important first'], ['外观：{}', 'Theme: {}'], ['樱花', 'Sakura'], ['海盐', 'Sea salt'], ['极夜', 'Midnight'], ['换个颜色', 'Change color'], ['换颜色：{}', 'Change color: {}'], ['颜色：{}', 'Color: {}'], ['共 {} 门 · 最多同步 25 门 · 点课程左边的色块可以换颜色', '{} total · up to 25 synced · click a course’s color tile to change it'],
  ['不急 · 下一件要交的', 'No rush · next up'], ['接下来 3 天没有截止事项。', 'Nothing due in the next 3 days.'], ['接下来 3 天没有截止事项，今天已完成 {} 件。', 'Nothing due in the next 3 days; {} done today.'],
  ['现在最该做 · 今日计划共 {} 件', 'Do this now · {} in today’s plan'], ['成绩还没传过来', 'Grades haven’t arrived yet'], ['电脑上的插件更新到 1.12.2 以后同步一次，这里就能看到每门课的成绩和 GPA。', 'Once the extension on your computer updates to 1.12.2 and syncs, your course grades and GPA show up here.'], ['老师公布的总成绩', 'Final grade posted by the instructor'], ['按你确认的权重', 'Using the weights you confirmed'], ['按成绩册的权重', 'Using the gradebook’s weights'], ['按 syllabus 的权重', 'Using the syllabus weights'], ['得分率（没算权重）', 'Points earned (unweighted)'], ['按最常见的分数线估算，正式 GPA 以 Albert 为准。学分和计不计入在电脑上改。', 'Estimated with the most common cutoffs; Albert has your official GPA. Change credits and what counts on your computer.'], ['{} 项成绩', '{} grades'], ['不计入 GPA', 'Not in GPA'], ['还没有课程', 'No courses yet'], ['本学期', 'This term'], ['勾选完成会同步回电脑上的插件。', 'Ticking items off syncs back to the extension on your computer.'], ['Android：Chrome 菜单 →"添加到主屏幕"。', 'Android: Chrome menu → Add to Home screen.'],
  ['只在这台手机上生效', 'This phone only'],
  ['电脑关着也更新', 'Update while your computer is off'],
  ['没开启', 'Off'],
  ['读取出错', 'Read error'],
  ['现在只有电脑开着 Chrome 的时候才会更新。', 'Right now it only updates while Chrome is open on your computer.'],
  ['用 Brightspace 的日历订阅：老师新加的作业、改了的截止时间，电脑关着也会出现在手机上，提醒邮件也照发。它只有截止时间，交没交、成绩还是要等电脑同步。', 'Uses Brightspace’s calendar subscription: new assignments and changed deadlines reach your phone and reminder emails even when your computer is off. It only carries deadlines — submission status and grades still wait for your computer to sync.'],
  ['服务器每 15 分钟看一次，上次是 {}，日历里有 {} 个要交的事项。', 'The server checks every 15 minutes (last: {0}); the calendar has {1} items due.'],
  ['服务器每 15 分钟看一次，日历里有 {} 个要交的事项。', 'The server checks every 15 minutes; the calendar has {} items due.'],
  ['{}（上次成功：{}）', '{0} (last success: {1})'],
  ['已开启，读到 {} 个要交的事项', 'On — found {} items due'],
  ['没开成：{}', 'Couldn’t turn it on: {}'],
  ['先把链接贴进来', 'Paste the link first'],
    ['找到了，已开启（{} 个事项）', 'Found it — on ({} items)'],
  ['没自动找到，按下面的步骤复制一次链接', 'Couldn’t find it automatically — copy the link once using the steps below'],
  ['自动找不到？自己复制一次（1 分钟）', 'Not found automatically? Copy it once (1 minute)'],
  ['打开 Brightspace，点顶部的 Calendar。', 'Open Brightspace and click Calendar at the top.'],
  ['点 Settings，勾上 Enable Calendar Feeds，保存。', 'Click Settings, tick Enable Calendar Feeds, and save.'],
  ['点 Subscribe，选 All Calendars and Tasks，复制下面那串链接。', 'Click Subscribe, choose All Calendars and Tasks, and copy the link shown.'],
  ['贴到这里，点"开启"。', 'Paste it here and click Turn on.'],
  ['开启', 'Turn on'],
  ['日历订阅链接', 'Calendar subscription link'],
  ['这个链接等于一把只能看日历的钥匙，别发给别人；想作废就在 Brightspace 的日历设置里关掉再打开订阅。', 'This link is a key that can only read your calendar — don’t share it. To revoke it, turn calendar feeds off and on again in Brightspace’s calendar settings.'],
  ['插件 {}同步 · 日历 {}更新', 'Extension synced {0} · calendar updated {1}'],
  ['服务器每 15 分钟看一次 Brightspace 的日历，有 {} 个要交的事项。交没交、成绩还是要等电脑同步。', 'The server checks your Brightspace calendar every 15 minutes: {} items due. Submission status and grades still wait for your computer.'],
  ['把 Brightspace 的日历订阅链接贴进来：老师新加的作业、改了的截止时间，电脑关着也会更新。', 'Paste your Brightspace calendar subscription link: new assignments and changed deadlines update even when your computer is off.'],
  ['Brightspace → Calendar → Settings 勾上 Enable Calendar Feeds → Subscribe → 复制链接。电脑上的插件也会试着自动帮你开。', 'Brightspace → Calendar → Settings, tick Enable Calendar Feeds → Subscribe → copy the link. The extension on your computer also tries to turn this on for you.'],
  ['读不了', 'Can’t read it'],
  ['已开启', 'On'],
  ['已关闭', 'Turned off'],
  ['只支持 {} 的日历订阅链接', 'Only calendar subscription links from {} are supported'],
  ['这不像一个链接', 'That doesn’t look like a link'],
  ['链接要以 https:// 开头', 'The link must start with https://'],
  ['不是日历订阅链接（应该长这样：…/d2l/le/calendar/feed/user/feed.ics?token=…）', 'That isn’t a calendar subscription link (it should look like …/d2l/le/calendar/feed/user/feed.ics?token=…)'],
  ['链接失效了（可能在 Brightspace 里重新生成过），请重新复制一次', 'The link no longer works (it may have been regenerated in Brightspace) — copy it again'],
  ['拿到的不是日历（链接可能失效了，或者需要重新登录才能看）', 'That didn’t return a calendar (the link may have expired)'],
  ['连 Brightspace 超时', 'Timed out reaching Brightspace'],
  ['这个链接读不了', 'Couldn’t read this link'],
  ['要先登录课程助手账号', 'Log in to your Course Helper account first'],
  ['先同步一次，读到课程以后才能找', 'Sync once first so your courses are known'],
  ['没在 Brightspace 里找到订阅链接', 'Couldn’t find the subscription link in Brightspace'],
  ['一键开启', 'Turn on in one click'],
  ['复制查找记录', 'Copy the lookup log'],
  ['开不了的时候，把这份记录发给开发者', 'If it won’t turn on, send this log to the developer'],
  ['还没有记录，先点一次"一键开启"', 'No log yet — click “Turn on in one click” first'],
  ['已复制查找记录', 'Lookup log copied'],
  ['复制不了', 'Couldn’t copy'],
  ['"一键开启"会在后台打开一下 Brightspace 的日历页，替你在日历设置里打开订阅（Enable Calendar Feeds），再把订阅链接交给服务器。', '“Turn on in one click” briefly opens Brightspace’s calendar in the background, enables Calendar Feeds in your calendar settings, and hands the subscription link to the server.'],
  ['让手机在电脑关着的时候也能更新', 'Keep your phone updated while your computer is off'],
  ['点一下开启：会替你在 Brightspace 的日历设置里打开订阅，之后老师新加的作业、改了的截止时间，电脑关着也会到手机和提醒邮件里。', 'One click: it enables Calendar Feeds in your Brightspace calendar settings, so new assignments and changed deadlines reach your phone and reminder emails even when your computer is off.'],
  ['正在开启…', 'Turning on…'],
  ['不用了', 'No thanks'],
  ['没能自动开启，在设置里可以手动贴链接', 'Couldn’t turn it on automatically — you can paste the link in Settings'],
  ['要先登录 Brightspace', 'Log in to Brightspace first'],
  ['最近要交的', 'Due next'],
  ['公告还没传过来', 'Announcements haven’t arrived yet'],
  ['电脑上的插件更新到 1.14.0 以后同步一次，这里就能看到各门课的公告。', 'Once the extension on your computer updates to 1.14.0 and syncs, course announcements show up here.'],
  ['最近 45 天各门课都没有公告。', 'No announcements in any course in the last 45 days.'],
  ['课程公告', 'Course announcements'],
  ['公告是电脑上的插件同步时读到的；点一条可以展开全文。', 'Announcements come from the extension’s sync on your computer; tap one to read it in full.'],
  ['消息提醒', 'Notifications'],
  ['这里开不了', 'Not available here'],
  ['iPhone / iPad 要先把这个页面"添加到主屏幕"，再从主屏幕上的图标打开，才能开通知（需要 iOS 16.4 以上）。', 'On iPhone / iPad, first Add to Home Screen, then open it from the Home Screen icon to enable notifications (iOS 16.4 or later).'],
  ['这个浏览器不支持网页通知。换 Safari（添加到主屏幕后）或 Chrome 打开试试。', 'This browser doesn’t support web notifications. Try Safari (after Add to Home Screen) or Chrome.'],
  ['这台手机会收到通知', 'This phone will get notifications'],
  ['打开后，下面勾选的事情会直接通知到这台手机', 'When on, the things ticked below notify this phone directly'],
  ['快截止了', 'Due soon'],
  ['截止前 24 小时和 3 小时各提醒一次', 'One reminder 24 hours before and one 3 hours before'],
  ['老师发了公告', 'New announcement'],
  ['新作业 / 截止时间改了', 'New assignment / deadline changed'],
  ['发一条测试通知', 'Send a test notification'],
  ['发了一条测试通知，几秒内应该能收到', 'Test notification sent — it should arrive within seconds'],
  ['公告、出分要等电脑上的插件同步到才知道；截止提醒和日历订阅里的新作业，电脑关着也会通知。', 'Announcements and grades are only known once the extension on your computer syncs; deadline reminders and new assignments from the calendar subscription notify you even when your computer is off.'],
  ['通知已打开', 'Notifications on'],
  ['通知已关闭', 'Notifications off'],
  ['这个账号还没有打开通知的设备', 'No device has notifications turned on for this account'],
  ['推送服务没收下，稍后再试', 'The push service didn’t accept it — try again later'],
  ['这个设备的推送地址不认识', 'Unrecognized push address for this device'],
  ['中文概括', 'In Chinese'],
  ['正在给公告写中文概括 {}', 'Writing Chinese summaries for announcements {}'],
  ['在这台电脑上用 Chrome 自带的 AI 算，内容不会发出去', 'Runs on this computer with Chrome’s built-in AI; nothing is sent out'],
  ['给每条公告配一段中文概括', 'Add a Chinese summary to each announcement'],
  ['用 Chrome 自带的本地翻译，第一次要下载一个小模型', 'Uses Chrome’s on-device translation; the first run downloads a small model'],
  ['导出给 AI', 'Export for AI'],
  ['导出讲义给 AI', 'Export lectures for AI'],
  ['把这门课课件里的文字合成一个文件，方便上传给 AI', 'Combine the text of this course’s files into one file you can upload to an AI'],
  ['把课件里的文字合成一个文件，方便上传给 AI', 'Combine the text of these files into one file you can upload to an AI'],
  ['正在导出，等这一门做完', 'An export is already running — wait for it to finish'],
  ['这门课没有能读出文字的课件', 'No files with readable text in this course'],
  ['导出「{}」的课件文字？', 'Export the text of “{}”?'],
  ['会读 {} 份课件（PDF / Word / PPT），合成一个文件存到"下载"里，你可以直接上传给 AI。大概要 {} 分钟，期间别关这个页面。图片和扫描页里的字读不出来。', 'Reads {0} files (PDF / Word / PowerPoint) and saves one combined file to Downloads that you can upload to an AI. Takes about {1} min — keep this page open. Text inside images and scanned pages can’t be read.'],
  ['开始导出', 'Start export'],
  ['要先登录 Brightspace：点右上角"同步"登录后再导出', 'Log in to Brightspace first: click Sync at the top right, then export again'],
  ['一份都没读出来', 'Nothing could be read'],
  ['导出好了：{} 份课件、约 {}k 字', 'Exported: {0} files, about {1}k characters'],
  ['导出好了：{} 份课件、约 {}k 字，分成 {} 个文件', 'Exported: {0} files, about {1}k characters, split into {2} files'],
  ['导出好了：{} 份课件、约 {}k 字；{} 份没读出来（文件末尾列着）', 'Exported: {0} files, about {1}k characters; {2} couldn’t be read (listed in the file)'],
  ['导出好了：{} 份课件、约 {}k 字，分成 {} 个文件；{} 份没读出来（文件末尾列着）', 'Exported: {0} files, about {1}k characters, split into {2} files; {3} couldn’t be read (listed in the file)'],
  ['导出出错：{}', 'Export failed: {}'],
  ['正在导出 {} / {}', 'Exporting {0} / {1}'],
  ['停止', 'Stop'],
  ['读完手上这份就停，已经读到的会照常导出', 'Stopping after the current file; what’s been read so far will still be exported'],
  ['这次同步没读全，先显示上次的数据', 'This sync was incomplete — showing the previous data for now'],
  ['这次有 {} 项没从 Brightspace 读到，先保留上次的', '{} items couldn’t be read from Brightspace this time — keeping the previous ones'],
  ['可能是 Brightspace 暂时有问题，过一会儿再点"同步"；一直这样的话在设置里点"复制诊断信息"发给开发者。', 'Brightspace may be having a temporary problem — try Sync again in a bit. If it keeps happening, use “Copy diagnostics” in Settings and send it to the developer.'],
  ['{}可能是 Brightspace 暂时有问题，过一会儿再点"同步"；一直这样的话在设置里点"复制诊断信息"发给开发者。', '{}Brightspace may be having a temporary problem — try Sync again in a bit. If it keeps happening, use “Copy diagnostics” in Settings and send it to the developer.'],
  ['再同步一次', 'Sync again'],
  ['正在打包 / 导出，等这一门做完', 'Already packing or exporting — wait for it to finish'],
  ['把 {} 个文件打成一个 zip？', 'Pack {} files into one zip?'],
  ['「{}」的课件原文件会打包成一个 zip 存到"下载"里（按章节分好文件夹）。大概要 {} 分钟，期间别关这个页面。', 'The original files of “{0}” are packed into one zip in Downloads (in folders by module). Takes about {1} min — keep this page open.'],
  ['开始打包', 'Start'],
  ['正在打包 {} / {}', 'Packing {0} / {1}'],
  ['要先登录 Brightspace：点右上角"同步"登录后再下载', 'Log in to Brightspace first: click Sync at the top right, then download again'],
  ['一个文件都没读到', 'No files could be read'],
  ['打包好了：{} 个文件、{} MB', 'Done: {0} files, {1} MB'],
  ['打包好了：{} 个文件、{} MB；{} 个没下载到（包里有清单）', 'Done: {0} files, {1} MB; {2} couldn’t be downloaded (listed inside the zip)'],
  ['打包出错：{}', 'Packing failed: {}'],
  ['没找到课程助手下载过的这门课的文件', 'No files downloaded by Course Helper were found for this course'],
  ['删除 {} 个已下载的文件？', 'Delete {} downloaded files?'],
  ['会从电脑上删掉课程助手下载到"下载/{}/"里的 {} 个文件（{} MB）。删了不能恢复，需要的话可以重新下载。你自己放进去的文件、别处的文件不会动。', 'This deletes from your computer the {1} files ({2} MB) that Course Helper downloaded into “Downloads/{0}/”. This can’t be undone, but you can download them again. Files you put there yourself and files elsewhere are not touched.'],
  ['删掉了 {} 个文件（空文件夹要自己删一下）', 'Deleted {} files (empty folders are left for you to remove)'],
  ['没删成：{}', 'Couldn’t delete: {}'],
  ['清理已下载', 'Clean up downloads'],
  ['删掉课程助手以前一个一个下载到电脑上的这门课的文件', 'Delete this course’s files that Course Helper previously downloaded one by one'],
  ['原文件（PDF / PPT…）打成一个 zip，自己留着看', 'Original files (PDF / PPT…) in one zip, to keep'],
  ['只要文字：把课件里的文字合成一个文件，上传给 AI 提问用', 'Text only: combines the text of the files into one file to upload to an AI'],
  ['讲义 zip（{}）', 'Lectures zip ({})'],
  ['原文件 zip（{}）', 'Files zip ({})'],
  ['讲义原文件 zip（{}）', 'Lectures zip ({})'],
  ['文字版给 AI', 'Text for AI'],
  ['讲义文字版给 AI', 'Lecture text for AI'],
  ['做完手上这份就停，已经读到的会照常保存', 'Stopping after the current file; what’s been read so far is still saved'],
  ['提前多久提醒（可以多选）', 'Remind me this long before (pick any)'],
  ['一个都没选，不会收到截止提醒', 'Nothing selected — you won’t get deadline reminders'],
  ['没交的作业 / 测验，按下面选的倒计时提醒', 'Unsubmitted assignments / quizzes, at the countdowns picked below'],
  ['只提示哪门课来了通知，内容点开再看', 'Only says which course — open the app to read it'],
  ['通知里的时间按这台手机自己的时间写。公告、出分要等电脑上的插件同步到才知道；截止提醒和日历订阅里的新作业，电脑关着也会通知。', 'Times in notifications use this phone’s own clock. Announcements and grades arrive after the extension on your computer syncs; deadline reminders and new work from the calendar feed arrive even when the computer is off.'],
  ['主题', 'Theme'],
  ['显示全部日期', 'Show all days'], ['这天没有截止的事项', 'Nothing due this day'], ['{}/{}', '{0}/{1}'],
  [' · 只看 {} 月 {} 日', ' · only {0}/{1}'], ['只看 {} 月 {} 日', 'only {0}/{1}'],
  ['有新版本时会自动更新，不用重新安装。', 'New versions install automatically — no reinstalling.'],
  ['测试更新', 'Test update'], ['模拟收到一个新版本，完整走一遍更新流程', 'Simulate a new version and run the full update flow'],
  ['已模拟"检测到更新"：看右下角的通知或页面顶部的绿色横幅，点"立即更新"', 'Simulated "Update available": see the notification or the green banner at the top, then click "Update now"'],
  ['检测到更新：课程助手 {}（测试）', 'Update available: Course Helper {} (test)'],
  ['✓ 测试成功：更新流程正常', '✓ Test passed: updates work'],
  ['插件已重新加载，{} 个页面已在原位置重新打开。真正有新版本时就是这样。', 'The extension reloaded and {} page(s) reopened in place. That\'s exactly what a real update looks like.'],
  ['插件已重新加载。真正有新版本时就是这样（当时没开着插件页面，所以没有需要恢复的页面）。', 'The extension reloaded. That\'s what a real update looks like (no Course Helper pages were open, so nothing needed reopening).'],
  ['这是一次测试更新：点"立即更新"后插件会重新加载', 'This is a test update: click "Update now" and the extension reloads'],
  ['开着的课程助手页面会在原位置自动重新打开', 'Open Course Helper pages reopen in the same place automatically'],
  ['外观', 'Appearance'], 
  ['浅色', 'Light'], ['深色', 'Dark'],
  ['自动同步', 'Auto sync'], ['自动同步间隔', 'Auto sync interval'], ['每 {} 分钟', 'Every {} min'],
  [' · 另外打开插件、在 Brightspace 交完作业、电脑从休眠回来时也会马上同步', ' · It also syncs right away when you open the extension, after you submit on Brightspace, and when your computer wakes up'],
  ['这个邮箱已经注册过，已帮你登录：{}', 'That email was already registered — logged you in: {}'],
  ['这个邮箱已经注册过了，请输入当时设置的密码登录。', 'This email is already registered — log in with the password you set.'],
  ['注册时名字填错了？点下面的按钮，把注册的姓名改成和 Brightspace 一样，马上重新核对。', 'Typed your name wrong when signing up? Click below to change it to match Brightspace and check again right away.'],
  ['正在修改…', 'Updating…'], ['改成 {} {}', 'Change to {0} {1}'], ['已改成 {} {}，正在重新核对…', 'Changed to {0} {1} — checking again…'],
  ['展示', 'Presentation'], ['我的事项', 'My items'], ['我添加的', 'Added by me'], ['添加截止', 'Add deadline'], ['编辑', 'Edit'], ['删除', 'Delete'], ['已删除', 'Deleted'],
  ['添加截止事项', 'Add a deadline'], ['编辑截止事项', 'Edit deadline'],
  ['比如 presentation、小组讨论、自己定的 deadline。会和 Brightspace 的截止时间一起显示、提醒，也会同步到手机和提醒邮件。', 'E.g. a presentation, group meeting or your own deadline. It shows up and gets reminders alongside Brightspace deadlines, and syncs to your phone and reminder emails.'],
  ['标题', 'Title'], ['类型', 'Type'], ['日期', 'Date'], ['时间', 'Time'], ['备注（可选）', 'Note (optional)'], ['例如 Final presentation', 'e.g. Final presentation'],
  ['例如 第 3 组，10 分钟', 'e.g. Group 3, 10 minutes'], ['我的事项（不属于某门课）', 'My items (no course)'],
  ['先写个标题', 'Please enter a title'], ['日期或时间不对', 'Invalid date or time'], ['已添加：{}', 'Added: {}'],
  ['今天展示 · {}', 'Presenting today · {}'], ['明天展示，最后准备', 'Presenting tomorrow — final prep'], ['{} 天后展示，开始准备', 'Presenting in {} days — start preparing'],
  [' · 登录后课程助手会自动读取你的课程，并核对姓名。', ' · Once you log in, Course Helper reads your courses and checks your name automatically.'],
  ['正在读取 Brightspace…', 'Reading Brightspace…'], ['读取', 'Read'],
  ['还没读取 Brightspace。确认 Chrome 里已经登录 Brightspace，然后点"读取"。', 'Brightspace hasn\'t been read yet. Make sure you\'re logged in to Brightspace in Chrome, then click "Read".'],
  // ---------- 作业详情 ----------
  ['关闭', 'Close'], ['刷新', 'Refresh'], ['正在刷新…', 'Refreshing…'], ['更新于 {}', 'Updated {}'], ['在 Brightspace 打开', 'Open in Brightspace'],
  ['嵌入的内容（点这里打开）', 'Embedded content (click to open)'], ['下载', 'Download'], ['全部下载', 'Download all'],
  ['评分项', 'Criterion'], ['{} 分', '{} pts'], ['截止', 'Due'], ['考试时间', 'When'], ['开放', 'Opens'], ['迟交截止', 'Late until'],
  ['{}（截止后还能交，一般算迟交）', '{} (still accepted after the deadline, usually marked late)'], ['关闭时间', 'Closes'],
  ['分值', 'Points'], ['限时', 'Time limit'], ['次数', 'Attempts'], ['不限次数', 'Unlimited'], ['{} 次', '{}'],
  ['密码', 'Password'], ['需要密码（老师会告诉你）', 'Password required (your instructor will share it)'],
  ['地点', 'Location'], ['形式', 'Format'], ['小组作业', 'Group assignment'], ['提交方式', 'Submission'],
  ['在线输入文字', 'Text typed online'], ['纸质提交', 'On paper'], ['现场考核', 'In person'], ['文件类型', 'File types'],
  ['正在从 Brightspace 读取作业要求…', 'Loading details from Brightspace…'],
  ['刷新失败：Brightspace 登录过期了，下面是之前读到的内容。', 'Couldn\'t refresh — your Brightspace login expired. Showing what was loaded before.'],
  ['刷新失败，下面是之前读到的内容。', 'Couldn\'t refresh. Showing what was loaded before.'],
  ['成绩与评语', 'Grade & feedback'], ['要求', 'Instructions'],
  ['老师没有在 Brightspace 上写考试说明。', 'No exam instructions on Brightspace.'],
  ['老师没有在 Brightspace 上写说明，可能写在附件或课件里。', 'No instructions on Brightspace — they may be in an attachment or the course content.'],
  ['附件（{}）', 'Attachments ({})'], ['相关链接', 'Links'], ['评分标准', 'Rubric'], ['我的提交', 'My submissions'],
  ['最近一次', 'Latest'], ['第 {} 次', 'Attempt {}'], ['{} 提交', 'Submitted {}'], ['迟交', 'Late'],
  ['Brightspace 上还没有你的提交记录。', 'No submissions from you on Brightspace yet.'],
  ['在 Brightspace 打开可以看到完整页面。', 'Open it in Brightspace to see the full page.'],
  ['需要登录 Brightspace 才能读取详情', 'Log in to Brightspace to load details'], ['在 Chrome 里登录 Brightspace 后再点开就行。', 'Log in to Brightspace in Chrome, then open this again.'],
  ['读不到这一项的详情', 'Couldn\'t load details for this item'],
  ['可能是网络问题，或者老师设置了不能通过接口查看。可以直接在 Brightspace 里打开。', 'It may be a network problem, or the course doesn\'t allow it. You can open it in Brightspace directly.'],
  ['开始下载 {} 个文件', 'Downloading {} files'], ['开始下载 {}', 'Downloading {}'], ['{} 个文件下载失败', '{} downloads failed'],
  ['查看详情（按住 Ctrl / ⌘ 点击直接在 Brightspace 打开）', 'View details (Ctrl / ⌘-click to open in Brightspace)'],
  ['点击立即从 Brightspace 同步', 'Click to sync from Brightspace now'],
  ['超过 2 天没同步时提醒我', 'Tell me when it hasn\'t synced for 2 days'],
  ['比如 Brightspace 登录过期了、电脑一直没开，提醒邮件用的就是旧数据，这时会发邮件告诉你', 'E.g. your Brightspace login expired or your computer was off — reminders would be based on old data, so you get an email'],
  // ---------- 错误提示（插件 / 服务器返回） ----------
  ['没有打开的 Brightspace 标签页', 'No open Brightspace tab'], ['标签页请求失败', 'The request through the tab failed'],
  ['未知错误', 'Unknown error'], ['网络错误', 'network error'], ['Brightspace 返回 {}：{}', 'Brightspace returned {0}: {1}'],
  ['服务器地址格式不对，例如 https://study.example.com', 'Invalid server address, e.g. https://study.example.com'],
  ['还没填服务器地址', 'Enter the server address first'], ['服务器返回 {}', 'Server returned {}'], ['请重新登录', 'Please log in again'],
  ['数据太大', 'The data is too large'], ['请求格式不对', 'Bad request'], ['请先登录', 'Please log in first'], ['账号不存在', 'Account not found'],
  ['没读到 Brightspace 上的姓名', 'Couldn\'t read your name from Brightspace'], ['先完成 Brightspace 姓名校验', 'Finish the Brightspace name check first'],
  ['管理员还没设置发信邮箱，暂时发不了邮件', 'The admin hasn\'t set up a sender email yet, so emails can\'t be sent'],
  ['一小时最多发 {} 封测试邮件', 'You can send up to {} test emails an hour'], ['原密码不对', 'Current password is wrong'],
  ['管理员暂时关闭了云同步', 'The admin has paused cloud sync'], ['接口不存在', 'Not found'], ['密码太长', 'Password is too long'],
  ['邮箱格式不对', 'Invalid email address'], ['这个邮箱已经注册过了，直接登录就行', 'This email is already registered — just log in'],
  ['邀请码不对或已经用完了', 'Invalid or used-up invite code'], ['邮箱或密码不对', 'Wrong email or password'],
  ['现在登录的 Brightspace 账号和之前绑定的不是同一个人', 'The Brightspace account you\'re logged in to isn\'t the one linked before'],
  ['这个 Brightspace 账号已经绑定了另一个课程助手账号', 'This Brightspace account is already linked to another Course Helper account'],
  ['按课程筛选', 'Filter by course'],
  // ---------- 加权成绩（syllabus 权重） ----------
  ['允许读取 {}', 'Allow reading {}'], ['正在读取 syllabus…', 'Reading the syllabus…'],
  ['这门课的 syllabus 是一个外部网页（{}）。Chrome 要你同意一次，课程助手才能读这个网站；只用来读 syllabus。', 'This course\'s syllabus is an external web page ({}). Chrome needs your OK once before Course Helper can read that site; it\'s only used to read the syllabus.'],
  ['未归类', 'Uncategorized'], ['这一项算在哪一类', 'Which category this counts toward'],
  ['* syllabus 给了两种权重：', '* The syllabus gives two possible weights: '],
  ['。这里先按加起来是 100% 的那一组算，实际用哪个看 syllabus 的说明，可以在"修改权重"里改。', '. For now this uses the set that adds up to 100%; check the syllabus for which applies and change it under "Edit weights".'],
  ['有 {} 项成绩还没归类，没算进去。在下面的成绩列表里，给它选一个类别就行。', '{} graded items aren\'t categorized yet and aren\'t counted. Pick a category for them in the list below.'],
  ['你自己添加的、不属于某门课的事项不再显示，也不再提醒（事项本身不会删除）。之后可以在 设置 → 课程管理 里加回来。', 'Items you added that don\'t belong to a course will no longer be shown or reminded about (they aren\'t deleted). You can add this back under Settings → Courses.'],
  ['移除后，你自己添加的、不属于某门课的事项不再显示，也不再提醒（事项本身不会删除）。随时可以加回来。', 'Items you added that don\'t belong to a course will no longer be shown or reminded about (they aren\'t deleted). You can add this back anytime.'],
  ['已添加 {}', 'Added {}'],
  ['预估累计 GPA', 'Estimated cumulative GPA'], ['预估 GPA（本学期）', 'Estimated GPA (this term)'],
  ['本学期 {} · {} 学分；加上以前的共 {} 学分', 'This term {0} · {1} credits; {2} credits including earlier terms'],
  ['按 {} 学分算；填上以前的 GPA 和学分可以算累计', 'Based on {} credits; enter your earlier GPA and credits for a cumulative figure'],
  ['以前的 GPA', 'Earlier GPA'], ['已修学分', 'Credits earned'], ['收起每门课的明细', 'Hide per-course details'], ['看每门课的明细、改学分', 'Per-course details and credits'],
  ['课程名', 'Course'], ['目前成绩', 'Current'], ['等级', 'Letter'], ['绩点', 'Points'], ['学分', 'Credits'], ['学分：{}', 'Credits for {}'],
  ['只是估算：学期没结束时按目前的成绩算；统一按 {}… 换算，各门课的实际分数线和老师最后的调分可能不同。学分默认 4，不算 GPA 的课把学分改成 0。正式 GPA 以 Albert 为准。', 'An estimate only: mid-term it uses your grades so far, converted with one common scale ({}…). Each course\'s real cutoffs and any final curve may differ. Credits default to 4; set a course to 0 to leave it out. Your official GPA is on Albert.'],
  ['复制读取记录', 'Copy read log'], ['读得不对时，把这份记录发给开发者', 'If it was read wrong, send this log to the developer'], ['读取记录已复制，粘贴发给开发者就行', 'Read log copied — paste it to the developer'], ['复制失败', 'Copy failed'],
  ['算进 GPA', 'In GPA'], ['计入', 'Count'], ['还没成绩', 'No grade yet'], ['算进 GPA：{}', 'Count {} in GPA'],
  ['加权成绩', 'Weighted grade'], ['待确认', 'Unconfirmed'], ['来源：', 'Source: '], ['课程概览', 'course overview'], ['（课程概览）', ' (course overview)'],
  ['确认 / 修改权重', 'Confirm / edit weights'], ['修改权重', 'Edit weights'], ['手动填写权重', 'Enter weights manually'], ['重新读取 syllabus', 'Re-read syllabus'],
  ['正在重新读取 syllabus…', 'Re-reading the syllabus…'], ['需要先登录 Brightspace 才能读取 syllabus', 'Log in to Brightspace first to read the syllabus'],
  ['正在找这门课的 syllabus…', 'Looking for this course\'s syllabus…'],
  ['找到了 syllabus，但没能从里面读出各部分的百分比（可能是扫描版、外部链接，或者写法比较特殊）。可以打开看一眼，手动填一次。', 'Found the syllabus, but couldn\'t read the grade breakdown from it (it may be a scan, an external link, or written in an unusual way). Open it and enter the weights once.'],
  ['读取 syllabus 时出错了，稍后会自动重试。', 'Something went wrong reading the syllabus. It will retry automatically.'],
  ['没在这门课的 Brightspace 里找到 syllabus（老师可能是用邮件或别的网站发的）。可以手动填一次各部分的权重。', 'No syllabus found in this course on Brightspace (it may have been sent by email or posted elsewhere). You can enter the weights once.'],
  ['按你确认的权重计算', 'Using the weights you confirmed'], ['按 Brightspace 成绩册里老师设的权重计算', 'Using the weights set in the Brightspace gradebook'], ['按 syllabus 里的权重估算', 'Estimated from the syllabus weights'],
  ['{} · 已出分的部分占总成绩 {}%', '{0} · graded work so far is {1}% of the final grade'],
  ['权重读到了，但还没有能算进去的成绩。', 'Weights found, but no grades to apply them to yet.'],
  ['这些权重是自动从 syllabus 里读出来的，可能读错或归错类。核对一下，点"确认 / 修改权重"后就一直按这个算。', 'These weights were read automatically from the syllabus and may be wrong or mis-matched. Check them and click "Confirm / edit weights" to lock them in.'],
  ['还没出分', 'Not graded yet'],
  ['有 {} 项成绩没能归到任何一类，没算进去。点"{}"可以手动归类。', '{0} graded items couldn\'t be matched to a category and aren\'t counted. Click "{1}" to assign them.'],
  ['各部分权重加起来是 {}%，不是 100%，请检查一下。', 'The weights add up to {}%, not 100% — please check.'],
  ['目标总成绩', 'Target grade'], ['目标成绩（%）', 'Target grade (%)'],
  ['剩下的部分不管拿多少分都能达到。', 'You\'ll reach it whatever you score on the rest.'],
  ['剩下的部分要平均拿到 {}%，已经超过满分，达不到了。', 'You\'d need {}% on the rest — more than full marks, so it\'s out of reach.'],
  ['剩下的部分（占总成绩 {}%）要平均拿到 {}%。', 'You need an average of {1}% on the rest ({0}% of the final grade).'],
  ['只是估算：去掉最低分、加分、出勤等特殊规则没有算进去，最终成绩以老师公布的为准。', 'An estimate only: rules like dropped lowest scores, extra credit or attendance aren\'t included. Your instructor\'s posted grade is what counts.'],
  ['（自动）没猜出来', '(auto) no match'], ['不计入', 'Don\'t count'], ['类别 {}', 'Category {}'], ['归类：{}', 'Category for {}'],
  ['这门课还没有出分的项目，出分后会自动归类。', 'Nothing graded in this course yet. Items are matched automatically once grades come in.'],
  ['合计 {}%', 'Total {}%'], ['例如 Homework', 'e.g. Homework'], ['类别名称', 'Category name'], ['权重（%）', 'Weight (%)'], ['删除这一类', 'Remove this category'],
  ['至少填一类（名称 + 权重）', 'Enter at least one category (name + weight)'], ['权重已保存，之后一直按这个算', 'Weights saved — grades will use them from now on'],
  ['确认 syllabus 里的权重', 'Confirm the syllabus weights'], ['各部分权重', 'Grade weights'],
  ['这是自动从 syllabus 读出来的，对照 syllabus 核对一下，不对的地方直接改。', 'Read automatically from the syllabus. Check against the syllabus and fix anything that\'s off.'],
  ['按 syllabus 里写的填，比如 Homework 30%、Midterm 30%、Final 40%。', 'Enter what the syllabus says, e.g. Homework 30%, Midterm 30%, Final 40%.'],
  ['加一类', 'Add category'], ['每项成绩算在哪一类', 'Which category each grade counts toward'], ['恢复自动', 'Reset to automatic'], ['已恢复成自动读取的权重', 'Back to the automatically read weights'],
  ['加权成绩（按 syllabus，待确认）', 'Weighted grade (from syllabus, unconfirmed)'], ['已出分项目的得分率（没算权重）', 'Average of graded items (unweighted)'],
  ['课程助手会自动找每门课的 syllabus，读出各部分的权重来算加权成绩；点一门课可以核对和修改。没读到权重的课显示的是没算权重的得分率。', 'Course Helper finds each course\'s syllabus automatically and uses its grade breakdown to compute a weighted grade. Click a course to check or edit. Courses without weights show an unweighted average.'],
  ['需要重新登录 NYU', 'Log in to NYU again'],
  ['后台自动登录没成功（NYU 需要你输入密码或 Duo 验证）。点这里登录一次，之后会自动继续同步。', 'Automatic sign-in didn\'t work (NYU needs your password or Duo). Click to sign in once and syncing continues automatically.'],
  ['后台自动登录没成功：NYU 需要你输入密码或 Duo 验证。登录一次后会自动继续同步。', 'Automatic sign-in didn\'t work: NYU needs your password or Duo. Sign in once and syncing continues automatically.'],
  ['课程助手：先登录 Brightspace，登录后自动同步', 'Course Helper: log in to Brightspace and it syncs automatically'],
  ['点这里打开 Brightspace 登录，登录后课程助手会自动开始同步。', 'Click to log in to Brightspace — Course Helper starts syncing automatically.'],
  ['，今天已完成 {} 件', ', {} done today'],
  ['{} 明天到期', '{} is due tomorrow'], ['插件 {}同步', 'Extension synced {}'],
  ['核对姓名失败：{}', 'Name check failed: {}'], ['正在核对姓名（Brightspace：{} {}）…', 'Checking your name (Brightspace: {0} {1})…'],
];

// ---------- 编译词典 ----------
const exact = new Map();
const patterns = [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const [zh0, en0] of D) {
  // 首尾空格不算（翻译时首尾空格会单独保留），这样 ' · xxx' 和 '· xxx' 都能对上
  const zh = zh0.trim();
  const en = en0.trim();
  if (!zh.includes('{}')) { if (!exact.has(zh) || zh0 === zh) exact.set(zh, en); continue; }
  const parts = zh.split('{}');
  const re = new RegExp(`^${parts.map(esc).join('([\\s\\S]*?)')}$`);
  let i = 0;
  const tpl = /\{\d\}/.test(en) ? en : en.replace(/\{\}/g, () => `{${i++}}`);
  // 文字一样多时，开头就是固定文字的句型优先（它通常是外层，比如"已过 {}"包着"15 小时"）
  patterns.push({ re, tpl, weight: parts.join('').length + (parts[0] ? 0.5 : 0), dot: parts[0].startsWith('·'), joined: zh.includes(' · ') });
}
patterns.sort((a, b) => b.weight - a.weight);
// 零碎词：整句和句型都对不上时，至少把常见词换掉
const words = [...exact.entries()].filter(([zh]) => zh.length <= 6).sort((a, b) => b[0].length - a[0].length);

// 英文单复数：数字是 1 时，后面的名词用单数（"1 items" → "1 item"）
const SINGULAR = {
  items: 'item', days: 'day', files: 'file', courses: 'course', deadlines: 'deadline', requests: 'request', notes: 'note',
  attachments: 'attachment', downloads: 'download', tasks: 'task', lectures: 'lecture', pts: 'pt', minutes: 'minute',
  hours: 'hour', exams: 'exam', grades: 'grade', attempts: 'attempt', messages: 'message', updates: 'update', submissions: 'submission', modules: 'module'
};

function single(s, depth, onlyDot = false) {
  if (exact.has(s)) return exact.get(s);
  // 用" · "拼起来的句子：只认本身也带" · "的句型，不然"{} 次"这种短句型会把整句吞掉，下面再拆开分别翻
  const joined = s.includes(' · ');
  for (const p of patterns) {
    if (onlyDot && !p.dot) continue;
    if (joined && !p.joined) continue;
    const m = p.re.exec(s);
    if (!m) continue;
    return p.tpl.replace(/\{(\d)\}( ([A-Za-z]+))?/g, (_, k, sp, word) => {
      const v = tr(m[Number(k) + 1] ?? '', depth + 1);
      if (word && String(v).trim() === '1' && SINGULAR[word]) return `${v} ${SINGULAR[word]}`;
      return v + (sp || '');
    });
  }
  return null;
}

function core(s, depth) {
  // 开头的 "· " 是拼接用的分隔符，先拿掉再翻（不然"{} 小时"这类句型会把它吞进去，翻成"· 15 left h"）
  // 词典里本来就以"· "开头的句型（比如" · 发到 {}"）优先
  if (s.startsWith('· ')) return single(s, depth, true) ?? `· ${tr(s.slice(2), depth + 1)}`;
  const hit = single(s, depth);
  if (hit != null) return hit;
  // 用 " · " 拼起来的句子：拆开分别翻译；能整体对上的几段（比如"本学期 · 未同步"）合在一起翻
  if (!s.includes(' · ')) return null;
  const parts = s.split(' · ');
  const out = [];
  for (let i = 0; i < parts.length;) {
    let j = parts.length;
    for (; j > i + 1; j--) if (exact.has(parts.slice(i, j).join(' · '))) break;
    const seg = parts.slice(i, j).join(' · ');
    out.push(exact.get(seg) ?? tr(seg, depth + 1));
    i = j;
  }
  return out.join(' · ');
}

/** 翻译一段文字（中文模式原样返回） */
export function tr(s, depth = 0) {
  if (lang === 'zh' || s == null) return s;
  const str = String(s);
  if (!CJK.test(str) || depth > 4) return str;
  const lead = str.match(/^\s*/)[0];
  const trail = str.match(/\s*$/)[0];
  const body = str.trim();
  const hit = core(body, depth);
  if (hit != null) return lead + hit + trail;
  // 句尾的中文标点
  const punct = body.match(/^(.*?)([。！？；：，、]+)$/);
  if (punct) { const h = core(punct[1], depth); if (h != null) return lead + h + trail; }
  let out = body;
  for (const [zh, en] of words) if (out.includes(zh)) out = out.split(zh).join(en);
  out = out.replace(/，/g, ', ').replace(/。/g, '. ').replace(/：/g, ': ').replace(/（/g, ' (').replace(/）/g, ')').replace(/、/g, ', ');
  return lead + out + trail;
}

// ---------- 自动翻译页面 ----------
const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT']);

function translateNode(n) {
  if (n.nodeType === 3) {
    if (n.parentNode && SKIP.has(n.parentNode.nodeName)) return;
    if (n.parentElement && n.parentElement.closest('[data-no-tr]')) return;
    const v = n.nodeValue;
    if (v && CJK.test(v)) { const t = tr(v); if (t !== v) n.nodeValue = t; }
    return;
  }
  if (n.nodeType !== 1 || SKIP.has(n.nodeName) && n.nodeName !== 'INPUT' && n.nodeName !== 'TEXTAREA') return;
  if (n.closest && n.closest('[data-no-tr]')) return;
  for (const a of ATTRS) {
    const v = n.getAttribute && n.getAttribute(a);
    if (v && CJK.test(v)) { const t = tr(v); if (t !== v) n.setAttribute(a, t); }
  }
  if (n.nodeName === 'INPUT' || n.nodeName === 'TEXTAREA') return;
  for (const c of n.childNodes) translateNode(c);
}

let observer = null;
/** 翻译整页，并持续翻译之后新出现的内容 */
export function translatePage(root = document.body) {
  if (lang === 'zh') { observer?.disconnect(); observer = null; return; }
  translateNode(root);
  if (document.title && CJK.test(document.title)) document.title = tr(document.title);
  if (observer) return;
  observer = new MutationObserver((list) => {
    if (lang === 'zh') return;
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else if (m.type === 'attributes') translateNode(m.target);
      else for (const n of m.addedNodes) translateNode(n);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
