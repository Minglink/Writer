import {
  PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS,
  type PublishPlatformAdapter
} from "@writer/contracts";

const COMMON_PAUSE_INDICATORS = [
  "[class*='captcha']",
  "[id*='captcha']",
  "iframe[src*='captcha']",
  "[class*='verify-bar']",
  "[class*='slider']"
];

export const BUILTIN_PUBLISH_ADAPTERS: PublishPlatformAdapter[] = [
  {
    id: "fanqie",
    name: "番茄小说",
    builtin: true,
    portalUrl: "https://fanqienovel.com/main/writer/book-manage",
    mobilePortalUrl: "https://fanqienovel.com/main/writer/book-manage",
    loginUrlHints: ["/login", "passport.fanqienovel", "sso."],
    minWordCount: 1000,
    maxWordCount: 20000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "button:has-text('新建章节'), a[href*='publish']",
      titleInput:
        "input[placeholder*='章节名'], input[placeholder*='标题'], .serial-editor-title input",
      bodyEditor:
        ".ProseMirror[contenteditable='true'], [contenteditable='true'][role='textbox'], textarea[placeholder*='正文']",
      saveDraftButton: "button.save-draft, button[data-action='save-draft']",
      scheduleToggle:
        "input[type='checkbox'][name*='schedule'], .schedule-switch",
      scheduleTimeInput:
        "input[placeholder*='定时'], input[placeholder*='时间']",
      publishButton: "button.publish-btn, button[type='submit']",
      confirmModalButton:
        ".arco-modal-footer button.arco-btn-primary, .byte-modal-footer button.byte-btn-primary",
      pauseIndicators: [
        ...COMMON_PAUSE_INDICATORS,
        ".arco-modal-wrapper",
        ".byte-modal-wrapper",
        "[class*='typo']",
        "[class*='sensitive']"
      ]
    },
    notes:
      "建议先在可见窗口登录番茄作家后台并进入目标作品的「章节管理 / 新建章节」页面；默认优先存草稿箱。"
  },
  {
    id: "qimao",
    name: "七猫中文网",
    builtin: true,
    portalUrl: "https://zuozhe.qimao.com/",
    mobilePortalUrl: "https://zuozhe.qimao.com/",
    loginUrlHints: ["/login", "passport.qimao"],
    minWordCount: 1000,
    maxWordCount: 20000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "a[href*='chapter/add'], .create-chapter-btn",
      titleInput: "input[placeholder*='章节标题'], input[name='title']",
      bodyEditor:
        "textarea[name='content'], .editor-content[contenteditable='true']",
      saveDraftButton: "button.btn-draft, button[data-action='draft']",
      scheduleToggle: "input[name='is_timing'], .timing-switch",
      scheduleTimeInput:
        "input[name='timing_time'], input[placeholder*='定时']",
      publishButton: "button.btn-publish, button[type='submit']",
      confirmModalButton: ".el-message-box__btns .el-button--primary",
      pauseIndicators: [
        ...COMMON_PAUSE_INDICATORS,
        ".el-dialog__wrapper",
        ".el-message-box__wrapper"
      ]
    },
    notes:
      "登录七猫作家后台并打开目标书目的新建章节页后，即可批量填充草稿或定时发布。"
  },
  {
    id: "qidian",
    name: "起点作家专区",
    builtin: true,
    portalUrl: "https://write.qq.com/",
    mobilePortalUrl: "https://write.qq.com/",
    loginUrlHints: ["passport.yuewen", "ptlogin", "/login"],
    minWordCount: 1000,
    maxWordCount: 20000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "a[href*='chapter'], .new-chapter-btn",
      titleInput:
        "input[placeholder*='请输入章节号与章节名'], input[placeholder*='章节名']",
      bodyEditor:
        ".ProseMirror[contenteditable='true'], textarea[placeholder*='请输入正文']",
      saveDraftButton: "button.save-draft, [data-eid*='save']",
      scheduleToggle: "input[type='checkbox'][name*='timing']",
      scheduleTimeInput: "input[placeholder*='发布时间']",
      publishButton: "button.publish-btn, [data-eid*='publish']",
      confirmModalButton: ".ui-dialog-footer .ui-button-primary",
      pauseIndicators: [
        ...COMMON_PAUSE_INDICATORS,
        "#tcaptcha_iframe",
        ".ui-dialog"
      ]
    },
    notes:
      "阅文后台风控较严，若出现滑块或确认弹窗，助手会自动暂停并交由作者在窗口内手动完成。"
  },
  {
    id: "jjwxc",
    name: "晋江文学城",
    builtin: true,
    portalUrl: "https://my.jjwxc.net/",
    mobilePortalUrl: "https://my.jjwxc.net/",
    loginUrlHints: ["login.jjwxc", "login.php"],
    minWordCount: 1000,
    maxWordCount: 30000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "a[href*='addchapter']",
      titleInput: "input[name='chaptertitle'], input#chaptertitle",
      bodyEditor: "textarea[name='chapterbody'], textarea#chapterbody",
      saveDraftButton: "input[name='draft'], button[name='draft']",
      scheduleToggle: "input[name='posttime_flag']",
      scheduleTimeInput: "input[name='posttime']",
      publishButton:
        "input[type='submit'][value*='发表'], button[type='submit']",
      confirmModalButton: "input[type='submit'][value*='确认']",
      pauseIndicators: [
        ...COMMON_PAUSE_INDICATORS,
        "img[src*='verify']",
        "#verifycode"
      ]
    },
    notes:
      "晋江后台支持存稿箱与定时发表，请先在可见窗口进入作品的「更新旧文 / 新增章节」页。"
  },
  {
    id: "zongheng",
    name: "纵横中文网",
    builtin: true,
    portalUrl: "https://author.zongheng.com/",
    mobilePortalUrl: "https://author.zongheng.com/",
    loginUrlHints: ["passport.zongheng", "/login"],
    minWordCount: 1000,
    maxWordCount: 20000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "a[href*='chapter/create']",
      titleInput: "input[placeholder*='章节名称'], input[name='chapterName']",
      bodyEditor: "textarea[name='content'], [contenteditable='true']",
      saveDraftButton: "button.draft-btn",
      scheduleToggle: "input[name='publishType']",
      scheduleTimeInput: "input[placeholder*='定时发布']",
      publishButton: "button.publish-btn",
      confirmModalButton: ".modal-footer .btn-primary",
      pauseIndicators: [...COMMON_PAUSE_INDICATORS, ".modal.show"]
    },
    notes:
      "登录纵横作家专区并进入作品新建章节页后，支持一键净化排版与批量存稿。"
  }
];

export function validatePortalUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("无效的平台地址");
  }
  const isLocalTest =
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
  if (parsed.protocol !== "https:" && !isLocalTest) {
    throw new Error(
      "平台地址必须使用 https://（本地测试仅允许 localhost/127.0.0.1）"
    );
  }
}

export function mergePlatformAdapters(
  customAdapters: PublishPlatformAdapter[]
): PublishPlatformAdapter[] {
  const byId = new Map<string, PublishPlatformAdapter>();
  for (const builtin of BUILTIN_PUBLISH_ADAPTERS) {
    byId.set(builtin.id, { ...builtin, builtin: true });
  }
  for (const custom of customAdapters) {
    byId.set(custom.id, { ...custom, builtin: false });
  }
  return [...byId.values()];
}
