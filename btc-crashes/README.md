# 💥 比特币崩盘史 | Bitcoin Crash History

> 完整记录比特币历史上每一次重大崩盘的真实数据与深度复盘分析
> 
> Complete record of every major Bitcoin crash with real data and deep analysis

🌐 **在线访问 | Live Site:** https://0xverybigorange.github.io/btc-crashes/

---

## 📊 数据覆盖 | Data Coverage

从 **2009年1月** 至今，涵盖 **2178天** 历史数据

包含 **24次** 重大崩盘（跌幅≥10%），其中：

- 🏆 **最大跌幅**: -92.4% (2011年Mt.Gox闪崩)
- 📉 **平均跌幅**: -33.8%
- ⏱️ **平均恢复时间**: 347天
- 🔴 **当前崩盘**: -64.4% (2025-10 至今)

## 🎯 功能特性 | Features

### 📈 数据可视化
- **对数坐标价格图表**: 完整展示BTC历史走势
- **崩盘区间标注**: 每次崩盘的高点→低点清晰可见
- **交互式悬浮提示**: 鼠标悬停查看详细价格与日期

### 💥 崩盘事件库
13个重大崩盘事件的完整档案：
- 2011年 Mt.Gox闪崩 (-93%)
- 2013-2015年 超级熊市 (-82%)
- 2017-2018年 加密寒冬 (-83%)
- 2020年 3·12黑色星期四 (-50%)
- 2021年 5·19中国矿业大迁徙 (-50%)
- 2021-2022年 LUNA/FTX三杀 (-75%)
- 2024年 日元套息平仓 (-29%)
- 2025-2026年 全球衰退恐慌 (-64%, 正在发生)
- ...等等

每个事件包含：
- 📅 准确的高点/低点日期与价格
- 📉 跌幅百分比
- ⏱️ 跌落天数 / 恢复天数
- 🎯 触发因素与核心事件
- 📖 完整叙事与历史背景
- 🏷️ 关键事件标签

### 📊 对比分析
- **排序表格**: 按跌幅/时间/恢复速度排序
- **统计指标**: 平均值、中位数、历史对比
- **当前状态**: 实时显示当前崩盘在历史中的位置

### 🌐 双语支持
- 🇨🇳 简体中文（默认）
- 🇬🇧 English（可切换）

## 🔧 技术实现 | Technical Details

### 数据来源 | Data Sources
- **blockchain.info**: 2009-至今的完整历史价格
- **Kraken API**: 近期1000天高精度OHLC数据
- **Coinbase API**: 实时当前价格

### 技术栈 | Tech Stack
- **前端**: 纯HTML + CSS + JavaScript (无框架依赖)
- **图表库**: Chart.js 4.4.1
- **数据处理**: Python 3 (fetch_data.py)
- **自动更新**: GitHub Actions (每日00:00 UTC)
- **托管**: GitHub Pages

### 项目结构
```
btc-crashes/
├── index.html              # 主页面
├── app.js                  # 交互逻辑与数据渲染
├── build_complete_data.py # 生成并校验数据包
├── summary.json           # 首屏：回撤、统计、参考价（不含日线）
├── series.json            # 已完成日线，图表进入视口后再加载
├── indicators.json        # 恐慌贪婪与已实现价格
├── events.csv             # 事件表，收盘低点和盘中最低并列
├── intraday_lows.json     # 已核实的日线最低价；每日更新会读它，不会把它丢掉
├── backtest.csv           # 事后回测的逐笔记录
├── crash_narratives.json  # 崩盘事件叙事库
└── README.md              # 本文件
```

## 🔄 数据更新机制 | Data Updates

### 自动更新
GitHub Actions 每天运行 `build_complete_data.py`。`test_metrics.py` 和 `test_publish_guard.py` 通过之后，才提交 `summary.json`、`series.json`、`indicators.json`、`events.csv`、`backtest.csv`。拉取或校验失败时脚本直接退出，不写文件、不提交，仓库和 Pages 上仍是上一份。

Pages 的发布源是 `main` 分支（不是 Actions 部署）。用 `GITHUB_TOKEN` 推上去的提交不会触发这次构建。数据有变化时，工作流会再请求一次 Pages 构建，等构建完成，然后用带查询参数的地址核对公网 `summary.json` 的 `generated_at`、最后一根日线和收盘价。对不上就让这次运行失败。

实时成交价不写入日线。日线只保留已经走完的 UTC 日。

### 手动更新
```bash
cd btc-crashes
python3 build_complete_data.py && python3 test_metrics.py
```

## 📱 响应式设计 | Responsive Design

- ✅ 桌面端：完整功能与大屏图表
- ✅ 移动端：触控优化，折叠布局
- ✅ 暗色主题：护眼设计，橙色点缀

## 🍊 项目集成 | Hub Integration

本站已集成到 **大橙子项目导航**：
- 点击页面右下角 🍊 按钮可跳转到其他项目
- 在 [hub首页](https://0xverybigorange.github.io/) 可找到所有项目入口

## ⚠️ 免责声明 | Disclaimer

本网站仅供**教育和研究目的**，展示历史数据分析，**不构成任何投资建议**。

加密货币投资存在极高风险，过去表现不代表未来结果。请自行承担投资风险。

---

## 👨‍💻 作者 | Author

**大橙子 🍊 | Big Orange**
- X (Twitter): [@0xVeryBigOrange](https://x.com/0xVeryBigOrange)
- GitHub: [0xVeryBigOrange](https://github.com/0xVeryBigOrange)

---

## 📜 License

MIT License - 自由使用，保留署名

---

*最后更新: 2026-12-05*
