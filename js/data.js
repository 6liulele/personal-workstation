// 学习资源数据（16 条，图标均为本地文件）。每张卡片整体都是一个链接，点击任意位置即可打开。
const RESOURCES = [
  { title: "ChatGPT", url: "https://chatgpt.com/", icon: "assets/icons/chatgpt.svg", desc: "AI 对话助手，可以用来提问、写作和学代码。", tags: ["AI", "问答"] },
  { title: "DeepSeek", url: "https://www.deepseek.com/", icon: "assets/icons/deepseek.svg", desc: "国产 AI 对话助手，适合查资料、理思路和练习代码。", tags: ["AI", "问答"] },
  { title: "Gemini", url: "https://gemini.google.com/", icon: "assets/icons/gemini.svg", desc: "Google 的 AI 助手，适合查资料、写作和整理思路。", tags: ["AI", "问答", "Google"] },
  { title: "Claude", url: "https://claude.ai/", icon: "assets/icons/claude.svg", desc: "Anthropic 的 AI 助手，擅长长文阅读、写作和代码解释。", tags: ["AI", "问答", "写作"] },
  { title: "Kimi", url: "https://www.kimi.com/", icon: "assets/icons/kimi.svg", desc: "月之暗面的 AI 助手，擅长长文本阅读和资料总结。", tags: ["AI", "问答", "长文本"] },
  { title: "通义千问", url: "https://tongyi.aliyun.com/", icon: "assets/icons/qwen.svg", desc: "阿里云的通义千问，适合中文问答、写作和文件处理。", tags: ["AI", "问答", "阿里"] },
  { title: "中国大学MOOC", url: "https://www.icourse163.org/", icon: "assets/icons/icourse163.png", desc: "高校名师课程，适合系统学习一门课。", tags: ["网课", "慕课"] },
  { title: "中国教育考试网", url: "https://cet.neea.edu.cn/", icon: "assets/icons/cet.png", desc: "四六级考试官方报名与成绩查询入口。", tags: ["四六级", "报名"] },
  { title: "菜鸟教程", url: "https://www.runoob.com/", icon: "assets/icons/runoob.png", desc: "适合零基础的入门教程，例子多、上手快。", tags: ["入门", "教程"] },
  { title: "力扣 LeetCode", url: "https://leetcode.cn/", icon: "assets/icons/leetcode.svg", desc: "算法和数据结构刷题网站，面试常用。", tags: ["算法", "刷题"] },
  { title: "CSDN", url: "https://www.csdn.net/", icon: "assets/icons/csdn.svg", desc: "中文技术社区，前端问题、博客和教程很多。", tags: ["技术社区", "博客"] },
  { title: "GitHub", url: "https://github.com/", icon: "assets/icons/github.svg", desc: "全球最大的代码托管和开源项目平台。", tags: ["代码", "开源"] },
  { title: "中国知网", url: "https://www.cnki.net/", icon: "assets/icons/cnki.png", desc: "查论文、期刊和学术资料的常用中文数据库。", tags: ["论文", "学术"] },
  { title: "哔哩哔哩", url: "https://www.bilibili.com/", icon: "assets/icons/bilibili.svg", desc: "视频教程和学习区，找网课、看技术分享很方便。", tags: ["视频", "编程", "B站"] },
  { title: "网易公开课", url: "https://open.163.com/", icon: "assets/icons/open163.png", desc: "国内外公开课和 TED 演讲，适合拓展知识面。", tags: ["公开课", "通识"] },
  { title: "中国研究生招生信息网", url: "https://yz.chsi.com.cn/", icon: "assets/icons/yz.svg", desc: "研究生招生政策、网上报名、成绩和调剂信息。", tags: ["考研", "报名"] }
];
