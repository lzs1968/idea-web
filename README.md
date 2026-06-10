# Idea Web

Idea Web 是一个基于本地 Ollama 模型的创意发散网页工具。它可以围绕一个词或短句生成相关联想词，并用花朵式画布展示发散关系。继续点击词语时，会在新的区域生成另一朵联想花，帮助用户从一个想法自然扩展到更多方向。

项目默认使用本地模型 `qwen3:14b`，不调用远程 LLM，也不需要任何云端 API key。

## 功能特点

- 本地 LLM 推理：默认调用 Ollama 的 `qwen3:14b`
- 词语发散：输入词语后生成 8 个相关联想词
- 花朵式画布：每次发散形成独立花状分支，减少互相干扰
- 连续扩散：点击任意词语，可在新区域继续生成下一组关联词
- 选择词语：右键词语加入选择，用多个词组合生成创意方案
- 大画布交互：支持拖拽、滚动和自动扩展
- 本地历史：历史记录和画布状态保存在浏览器本地
- 零构建依赖：使用 Node.js 原生 HTTP 服务和静态前端文件

## 适合场景

- 创意构思
- 选题发散
- 产品概念探索
- 内容栏目策划
- 品牌活动灵感整理
- 个人知识和词语联想练习

## 技术栈

- Node.js 原生 HTTP 服务
- HTML / CSS / JavaScript
- Ollama 本地模型接口
- 默认模型：`qwen3:14b`

## 目录结构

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
├── README.md
└── server.mjs
```

## 环境要求

- Node.js 20 或更高版本
- Ollama
- 已安装本地模型，例如：

```powershell
ollama pull qwen3:14b
```

确认模型存在：

```powershell
ollama list
```

## 启动项目

复制环境变量示例：

```powershell
Copy-Item .env.example .env
```

PowerShell 临时启动：

```powershell
$env:PORT="5175"
$env:OLLAMA_BASE_URL="http://localhost:11434"
$env:LOCAL_LLM_MODEL="qwen3:14b"
node server.mjs
```

浏览器打开：

```text
http://localhost:5175
```

也可以使用：

```powershell
npm start
```

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `5173` | 网页服务端口 |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama 服务地址 |
| `LOCAL_LLM_MODEL` | `qwen3:14b` | 本地模型名称 |

## 本地接口

### `POST /api/expand`

围绕输入词生成关联词。

请求示例：

```json
{
  "seed": "拍照",
  "anchor": "",
  "selected": [],
  "existing": []
}
```

返回示例：

```json
{
  "seedEn": "Taking Photos",
  "terms": [
    {
      "zh": "相机",
      "en": "Camera",
      "note": "拍照需要的工具",
      "style": "具体物件"
    }
  ],
  "model": "qwen3:14b"
}
```

### `POST /api/ideas`

用已选词组合生成创意方案。

请求示例：

```json
{
  "selected": ["相机", "构图", "光线"],
  "ideaType": "短视频栏目"
}
```

## 隐私说明

- 项目不内置远程 LLM API key
- 项目默认只调用本地 Ollama 服务
- 没有埋点、统计或第三方分析脚本
- 画布历史保存在当前浏览器的 `localStorage`
- `.env` 和 `.env.*` 已加入 `.gitignore`，不会被提交

更多细节见 [PRIVACY.md](PRIVACY.md)。

## 发布到 GitHub

如果你准备把项目开源到 GitHub，可以参考 [GITHUB_PUBLISH.md](GITHUB_PUBLISH.md)。

## License

MIT
