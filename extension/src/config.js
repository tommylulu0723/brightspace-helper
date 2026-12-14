// 发给同学之前，把这里改成你服务器的地址（例如 'https://study.example.com'），
// 同学装好插件后登录页就会自动填好，不用每个人手动输入。
export const DEFAULT_SERVER = 'https://ddl.tommyxiaoshu.cn';

// 设置了服务器地址时，必须注册 / 登录、并且姓名和 Brightspace 一致才能用
export const REQUIRE_LOGIN = !!DEFAULT_SERVER;

export const VERSION_NOTES = [
  {
    v: '1.19.0',
    d: '2026-12-14',
    items: ['电脑和手机可以按学期查看课程。默认在开课前一周自动切换，假期等待 Brightspace 新课，也可以手动回看已保存的学期。'],
    en: ['Filter by semester on desktop and mobile. Auto switches one week before classes start. Switch back to view saved semesters.']
  },
  {
    v: '1.18.0',
    d: '2026-12-10',
    items: [
      '电脑版换了新界面，和手机版同一套风格：左边是悬浮的侧栏（视图、搜索、课程都在里面），右上角只留操作按钮',
      '最近要交的那一项变成一张主题色大卡，倒计时更醒目',
      '手机版：往下拉可以刷新；公告列表只显示中文概括，点进去看英文原文；新版本会自己更新，不用关掉重开'
    ],
    en: [
      'New look on the computer, matching the phone version: a floating sidebar on the left (views, search and courses), with only action buttons at the top right',
      'The next thing due is now a large accent-colored card with a bigger countdown',
      'Phone: pull down to refresh; the announcement list shows the Chinese summary and opens the original on tap; new versions load by themselves'
    ]
  },
  {
    v: '1.17.0',
    d: '2026-12-09',
    items: [
      '手机版换了新界面：大标题、圆角分组卡片、悬浮的底栏，五个主题都适配了',
      '手机通知页可以切「全部 / 未读 / 按课程」；成绩页多了「最近出分」',
      '手机截止提醒可以自己选提前多久（1 小时到 3 天，可多选），时间按手机自己的时区显示',
      '公告通知只提示哪门课来了通知，不在锁屏上显示内容'
    ],
    en: [
      'New look for the phone version: large titles, rounded grouped cards and a floating tab bar, in all five themes',
      'Phone announcements can be filtered by All / Unread / By course; Grades adds “Recently graded”',
      'Pick how long before a deadline your phone reminds you (1 hour to 3 days); times follow the phone’s own time zone',
      'Announcement notifications only say which course, without showing the content on the lock screen'
    ]
  },
  {
    v: '1.16.0',
    d: '2026-12-08',
    items: [
      '课件"下载全部"改成打包成一个 zip（按章节分好文件夹），不再一个一个弹下载',
      '新增"清理已下载"：一键删掉以前一个一个下载到电脑上的某门课的文件',
      '按钮改了名字更好分：「原文件 zip」是原来的 PDF / PPT，「文字版给 AI」是只要文字、合成一个文件',
      '同步时 Brightspace 临时不给数据，不会再把原来的作业清空'
    ],
    en: [
      '“Download all” now packs a course’s files into one zip (folders by module) instead of many separate downloads',
      'New “Clean up downloads”: delete a course’s files that were previously downloaded one by one',
      'Clearer button names: “Files zip” is the original PDFs / slides, “Text for AI” is text only in one file',
      'If Brightspace temporarily returns nothing during a sync, your existing assignments are no longer wiped'
    ]
  },
  {
    v: '1.15.0',
    d: '2026-12-07',
    items: [
      '课件库多了"导出给 AI"：把一门课所有课件（PDF / Word / PPT）里的文字合成一个文件，直接上传给 AI 提问',
      '老师的公告会自动配一段中文概括，后台同步到新公告也会写好再传到手机'
    ],
    en: [
      'New “Export for AI” in Files: combines the text of a whole course’s PDFs, Word and PowerPoint files into one file you can upload to an AI',
      'Announcements get an automatic Chinese summary, including ones found by background sync'
    ]
  },
  {
    v: '1.14.0',
    d: '2026-12-05',
    items: [
      '手机网页多了"通知"页：各门课老师发的公告',
      '手机可以收消息提醒：快截止、新公告、出分、新作业 / 改期，每一类都能单独开关（手机网页 → 我的）',
      '首页大卡片改成只放最近要交的那一件；"电脑关着也更新"可以一键开启'
    ],
    en: [
      'New News tab on the mobile page with your instructors’ announcements',
      'Phone notifications for due-soon items, announcements, grades, and new or changed assignments — each type has its own switch (mobile page → Me)',
      'The big card now always shows whatever is due next; “Update while your computer is off” can be turned on in one click'
    ]
  },
  {
    v: '1.13.0',
    d: '2026-12-03',
    items: [
      '电脑关着也能更新：服务器用 Brightspace 的日历订阅，每 15 分钟看一次新作业和改了的截止时间（设置 → 账号里开启）',
      '手机上打的勾传到电脑更快了；手机网页课程筛选改成一排缩写，主题在手机上单独选'
    ],
    en: [
      'Updates while your computer is off: the server reads Brightspace’s calendar subscription every 15 minutes for new assignments and changed deadlines (turn on in Settings → Account)',
      'Ticks made on your phone reach your computer faster; the mobile course filter is now a row of initials, and the phone has its own theme'
    ]
  },
  {
    v: '1.12.2',
    d: '2026-12-02',
    items: [
      '手机网页重新做了：字小一号、一屏能看到更多，底部分成 待办 / 成绩 / 我的',
      '手机上可以看每门课的成绩和预估 GPA（成绩会跟着同步传到你的账号）',
      '没有要赶的事项时，首页大卡片显示下一件要交的；老师开在作业箱里的考试、presentation 能认出来'
    ],
    en: [
      'Redesigned mobile page: smaller type, more on one screen, with To do / Grades / Me tabs',
      'Course grades and estimated GPA on your phone (grades now sync to your account)',
      'When nothing is urgent the big card shows what is due next; exams and presentations set up as assignment folders are recognized'
    ]
  },
  {
    v: '1.12.0',
    d: '2026-12-02',
    items: [
      '首页最上面是一张大卡片："现在最该做"的那一件，带剩余时间',
      '考试单独置顶成倒计时卡片，下面直接挂着这门课的讲义',
      '截止时间可以按 周 / 月 的日历看，一眼看出哪天扎堆',
      '外观改成 5 套主题：浅色、深色、樱花、海盐、极夜（右上角调色盘）',
      '每门课的颜色可以自己选（设置 → 课程管理，点课程左边的色块）'
    ],
    en: [
      'A big "Do this now" card at the top of the home page, with the time left',
      'Exams are pinned as countdown cards with that course’s lecture files underneath',
      'Deadlines can be viewed as a week or month calendar, so crowded days stand out',
      'Five themes: Light, Dark, Sakura, Sea salt, Midnight (palette button, top right)',
      'Pick your own color for each course (Settings → Courses, click the color tile)'
    ]
  },
  {
    v: '1.11.0',
    d: '2026-11-30',
    items: [
      '新栏目"记录"：每份作业是什么时候交的、提前或迟交了多久',
      '逾期未交的作业汇总在一起，还有按时率和提交习惯'
    ],
    en: [
      'New "History" tab: when each assignment was submitted, and how early or late',
      'Overdue items are listed together, with your on-time rate and submission habits'
    ]
  },
  {
    v: '1.10.4',
    d: '2026-11-30',
    items: [
      '预估 GPA 里每门课可以选"计入 / 不计入"（默认计入）',
      '左上角标题旁边显示当前版本号'
    ],
    en: [
      'Each course in the GPA estimate can be set to count or not (counts by default)',
      'The current version number is shown next to the title'
    ]
  },
  {
    v: '1.10.1',
    d: '2026-11-30',
    items: [
      '能读嵌在 Brightspace 页面里的 syllabus 了（比如 SPS 的 Simple Syllabus）：会在后台打开页面、读完自动关掉',
      'syllabus 上写了学分的课，算 GPA 时自动用这个学分'
    ],
    en: [
      'Reads syllabi embedded in a Brightspace page (such as Simple Syllabus): the page is opened in the background, read, then closed',
      'When the syllabus states the credits, the GPA estimate uses them automatically'
    ]
  },
  {
    v: '1.10.0',
    d: '2026-11-30',
    items: [
      '成绩页新增预估 GPA：按每门课目前的成绩换算成字母等级和绩点，按学分加权',
      '填上以前的 GPA 和已修学分，可以算累计 GPA；每门课的学分可以改（默认 4，不算 GPA 的课填 0）',
      'syllabus 读取更准：能读链接里的网页，能读"20% or 25%"这种写法，成绩可以直接在列表里改归类'
    ],
    en: [
      'New estimated GPA on the Grades page: each course\'s current grade is converted to a letter and grade points, weighted by credits',
      'Enter your earlier GPA and credits for a cumulative GPA; credits per course are editable (default 4; use 0 to leave a course out)',
      'Better syllabus reading: linked web pages, "20% or 25%" weights, and a dropdown on each grade to change its category'
    ]
  },
  {
    v: '1.9.3',
    d: '2026-11-30',
    items: [
      '成绩列表里每一项后面多了一个下拉框，可以直接改它算在哪一类',
      '名字里看不出类型的成绩（比如 "Page Layout"）会默认算作作业',
      '能读懂"Midterm 20% or 25%"这种给了两种权重的 syllabus'
    ],
    en: [
      'Each graded item now has a dropdown to change which category it counts toward',
      'Grades whose names don\'t say what they are (e.g. "Page Layout") default to the assignments category',
      'Handles syllabi that give two possible weights, like "Midterm 20% or 25%"'
    ]
  },
  {
    v: '1.9.2',
    d: '2026-11-30',
    items: [
      'syllabus 只是一个链接（放在系里的网站、Google Docs 上）的课也能读了：会自动打开链接读里面的成绩构成',
      'NYU 的网站和 Google Docs 可以直接读；其他网站第一次需要你点一下"允许读取"'
    ],
    en: [
      'Courses whose syllabus is just a link (a department website, Google Docs) now work: Course Helper follows the link and reads the grade breakdown',
      'NYU sites and Google Docs are read directly; for other sites you click "Allow reading" once'
    ]
  },
  {
    v: '1.9.1',
    d: '2026-11-29',
    items: [
      '读 syllabus 更准了：能读懂"每行只写数字、百分号在表头"的权重表，不会再把评分标准当成权重',
      '会把所有像 syllabus 的文件都读一遍，挑最像成绩构成的那份；之前自动读到的结果会重新读一次'
    ],
    en: [
      'Better syllabus reading: handles grade tables where rows have bare numbers and the % is only in the header, and no longer mistakes a rubric for the grade breakdown',
      'Reads every syllabus-like file and picks the one that best matches a grade breakdown; earlier automatic results are re-read once'
    ]
  },
  {
    v: '1.9.0',
    d: '2026-11-29',
    items: [
      '成绩页现在会自动找每门课的 syllabus，读出各部分占多少（比如 Homework 30%、Midterm 30%），算出你当前的加权成绩',
      '可以填一个目标总成绩，看剩下的部分平均要拿多少分',
      '自动读到的权重会标"待确认"，点开核对或修改一次，之后一直按这个算；没读到的课也可以手动填'
    ],
    en: [
      'The Grades page now finds each course\'s syllabus automatically, reads the grade breakdown (e.g. Homework 30%, Midterm 30%) and shows your current weighted grade',
      'Set a target grade to see what you need to average on the remaining work',
      'Automatically read weights are marked "Unconfirmed" — check or edit them once and they stick; you can also enter weights by hand'
    ]
  },
  {
    v: '1.8.3',
    d: '2026-10-27',
    items: [
      'Brightspace 登录过期时，会在后台自动重新登录并同步，不用再跳转到 Brightspace 页面；只有 NYU 要求输入密码或 Duo 验证时才会提醒你'
    ],
    en: [
      'When your Brightspace session expires, Course Helper now signs back in and syncs in the background — no more jumping to Brightspace. You\'re only asked when NYU needs your password or Duo'
    ]
  },
  {
    v: '1.8.1',
    d: '2026-10-24',
    items: [
      '窗口拉窄、iPad 分屏和手机上排版更整齐：今日计划的标题不再被挤成一列，课程名放不下时显示省略号',
      '顶栏更紧凑，英文界面也能一行放下'
    ],
    en: [
      'Cleaner layout in narrow windows, iPad split view and on phones: Today\'s plan titles no longer squeeze into a column, and long course names are truncated neatly',
      'A more compact top bar that fits on one line in English too',
      'Fixed "1 items" and similar plurals'
    ]
  },
  {
    v: '1.8.0',
    d: '2026-10-23',
    items: [
      '点作业标题就能直接看详情：老师写的要求、附件、评分标准、分值、你的提交记录和成绩，不用再进 Brightspace 一层层点（按住 Ctrl / ⌘ 点还是直接打开 Brightspace）',
      '超过 2 天没同步（比如 Brightspace 登录过期、电脑一直没开）时，会发邮件提醒你，免得漏掉新作业；可以在设置 → 账号里关掉'
    ],
    en: [
      'Click an assignment title to see its details right here: instructions, attachments, rubric, points, your submissions and grade — no more clicking through Brightspace (Ctrl / ⌘-click still opens Brightspace)',
      'If it hasn\'t synced for 2 days (e.g. your Brightspace login expired or your computer was off), you get an email so you don\'t miss new work; turn it off in Settings → Account'
    ]
  },
  {
    v: '1.7.0',
    d: '2026-10-23',
    items: [
      '未来 7 天一览：一眼看出哪天作业扎堆，点某一天只看那天的',
      '遇到问题可以直接在插件里反馈（右上角 💬），回复也会显示在这里',
      '第一次使用有简单的引导',
      '有新动态时，插件图标上会出现紫色小圆点'
    ],
    en: [
      'Next 7 days at a glance: see which days are packed, and click a day to see just that day',
      'Send feedback right from the extension (💬 at the top right) — replies show up there too',
      'A short tour the first time you open it',
      'A purple dot on the toolbar icon when there are new updates'
    ]
  },
  {
    v: '1.6.5',
    d: '2026-10-23',
    items: [
      '自动同步更及时：默认每 10 分钟一次（可在设置里调整），打开插件、交完作业后也会马上同步',
      '更新更顺畅：有新版本时自动更新，开着的页面会在原位置重新打开',
      '可以手动切换浅色 / 深色外观',
      '修复：移除的课程同步后会重新出现'
    ],
    en: [
      'Fresher data: syncs every 10 minutes by default (adjustable in Settings), and right away when you open the extension or submit work',
      'Smoother updates: new versions install automatically, and open pages reopen where they were',
      'Switch between light and dark appearance',
      'Fixed: removed courses could reappear after a sync'
    ]
  },
  {
    v: '1.5.3',
    d: '2026-10-22',
    items: [
      '可以自己添加截止事项，比如 presentation、小组讨论，会一起显示和提醒',
      '主页右上角可以直接切换中文 / English'
    ],
    en: [
      'Add your own deadlines, such as presentations or group meetings — they show up and get reminders like everything else',
      'Switch between Chinese and English from the top bar'
    ]
  },
  {
    v: '1.4.1',
    d: '2026-10-22',
    items: ['支持中文和 English，界面、通知、手机网页和提醒邮件都会跟着切换'],
    en: ['Chinese and English: the interface, notifications, mobile web and reminder emails all follow your choice']
  },
  {
    v: '1.3.2',
    d: '2026-10-22',
    items: [
      '账号：注册时填写和 Brightspace 一致的姓名，核对通过后即可使用',
      '截止提醒邮件：截止前 24 小时和 3 小时提醒还没交的作业，电脑关机也会发',
      '手机 / iPad 网页版：随时查看截止时间和今日计划，可以添加到主屏幕'
    ],
    en: [
      'Accounts: sign up with your name as it appears on Brightspace; you\'re in once it\'s verified',
      'Reminder emails 24 hours and 3 hours before anything you haven\'t submitted — even when your computer is off',
      'Mobile / iPad web app for deadlines and your daily plan; add it to your home screen'
    ]
  },
  {
    v: '1.2.1',
    d: '2026-10-22',
    items: ['有新版本时一键更新，不用重新安装'],
    en: ['One-click updates — no reinstalling']
  },
  {
    v: '1.1.1',
    d: '2026-10-21',
    items: [
      '今日计划：每天告诉你先做哪几件事',
      '动态：公告、新课件、截止时间改动和出分，有变化会提醒你',
      '成绩：各门课已出分项目和最近出分一目了然'
    ],
    en: [
      'Today\'s plan: what to do first each day',
      'Updates: announcements, new files, due-date changes and grades, with alerts when something changes',
      'Grades: graded items and recent grades for every course at a glance'
    ]
  },
  {
    v: '1.0.0',
    d: '2026-10-21',
    items: [
      '所有课程的截止时间汇总在一起，能看出交没交，可以导出到日历',
      '课件库：按课程和章节整理课件，一键下载',
      '课程管理：移除不重要的课，或者把漏掉的课加回来'
    ],
    en: [
      'All your deadlines in one place, with submission status, and export to your calendar',
      'Course files organized by course and module, with one-click downloads',
      'Manage courses: remove ones you don\'t need or add back any that were missed'
    ]
  }
];
