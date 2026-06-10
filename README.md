# Idea Web

**Turn a single word into a living map of ideas.**  
Idea Web is a local-first creative thinking tool that helps you expand words, discover related directions, and turn scattered inspiration into usable ideas.

Idea Web 是一个本地优先的创意发散工具。输入一个词，它会生成一组相关联想词，并以花朵式画布呈现出来。你可以继续点击任意词语，让想法在新的区域继续开花，也可以选择多个词组合成创意方案。

它适合用来做选题发散、产品灵感、内容策划、品牌活动、创意练习，以及任何需要“从一个点长出更多可能性”的场景。

## Why Idea Web

很多灵感工具只会给你一串列表。Idea Web 更关注“看见关系”：

- 从一个词开始，把想法自然展开
- 用花朵式结构减少混乱，让每次发散都形成独立分支
- 保留上下文，帮助你从词语连接中发现新方向
- 本地模型运行，不依赖远程 API key
- 画布和历史留在浏览器本地，更适合个人灵感整理

## Core Features

- **Local-first AI**  
  默认调用本地 Ollama 模型，推荐 `qwen3:14b`。

- **Flower-style idea map**  
  每次发散形成一朵独立的“联想花”，更容易阅读和继续扩展。

- **Continuous expansion**  
  点击任意词语，可以在新区域继续生成下一组关联词。

- **Idea composition**  
  右键选择多个词语，再组合生成创意方案。

- **Large canvas**  
  支持拖拽、滚动和自动扩展，适合长时间发散。

- **Private by default**  
  不内置远程 LLM API key，没有分析脚本，历史保存在当前浏览器本地。

## Use Cases

- 内容选题发散
- 短视频栏目策划
- 产品概念探索
- 品牌活动创意
- 写作灵感整理
- 个人知识联想
- 本地 AI 创意工作流实验

## Tech Stack

- Node.js native HTTP server
- HTML / CSS / JavaScript
- Ollama local model API
- Default model: `qwen3:14b`

## Quick Start

Install and start Ollama, then pull a local model:

```powershell
ollama pull qwen3:14b
```

Clone and run the project:

```powershell
git clone <your-repository-url>
cd idea-web
$env:PORT="5175"
$env:OLLAMA_BASE_URL="http://localhost:11434"
$env:LOCAL_LLM_MODEL="qwen3:14b"
node server.mjs
```

Open:

```text
http://localhost:5175
```

Or use:

```powershell
npm start
```

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5173` | Web server port |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama service URL |
| `LOCAL_LLM_MODEL` | `qwen3:14b` | Local model name |

## Project Structure

```text
.
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
├── PRIVACY.md
├── README.md
└── server.mjs
```

## API

### `POST /api/expand`

Generate related terms from a seed word.

```json
{
  "seed": "photography",
  "anchor": "",
  "selected": [],
  "existing": []
}
```

### `POST /api/ideas`

Generate creative ideas from selected terms.

```json
{
  "selected": ["camera", "lighting", "composition"],
  "ideaType": "short video series"
}
```

## Philosophy

Idea Web is built around a simple belief: creative thinking is easier when ideas are visible, connected, and private enough to be messy.

Start with one word. Let it bloom.
