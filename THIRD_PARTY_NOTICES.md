# 第三方组件与模型

| 组件 | 仓库中的用途 | 许可与来源 |
| --- | --- | --- |
| SheetJS Community Edition 0.20.3 | 随附 `vendor/xlsx.full.min.js`，用于 Excel 读写 | [SheetJS 官方说明](https://docs.sheetjs.com/docs/miscellany/license/) · [Apache License 2.0](vendor/Apache-2.0.txt) |
| polygon-clipping | 随附 `vendor/polygon-clipping.umd.min.js`，用于多边形裁切与并集 | [项目上游](https://github.com/mfogel/polygon-clipping) · [随附 MIT 许可](vendor/polygon-clipping-LICENSE.md) |
| ImageGrains 2.0、Cellpose-SAM | 可选的本机识别环境，通过安装脚本获取 | [ImageGrains](https://github.com/dmair1989/imagegrains) · [Cellpose](https://github.com/MouseLand/cellpose) |
| IG2_full_set_cp_SAM | 可选模型，由下载脚本或手动获取 | [模型记录、作者和引用要求](https://doi.org/10.5281/zenodo.15728186) |

随附的两个 JavaScript 库按原发行文件分发。polygon-clipping 文件内另含 splaytree 及 Microsoft 运行时代码的署名与许可声明。IG2 模型文件由 Zenodo 独立分发；下载器用该记录公布的 MD5 值核对文件完整性。

## SheetJS 署名

SheetJS Community Edition -- https://sheetjs.com/  
Copyright (C) 2012-present SheetJS LLC.  
Licensed under the Apache License, Version 2.0. See [Apache-2.0.txt](vendor/Apache-2.0.txt).

使用 IG2 开展研究时，请按模型发布页引用分割方法及相关模型。[ImageGrains 2.0 方法文献](https://doi.org/10.5194/esurf-14-527-2026) · [Cellpose-SAM 方法文献](https://doi.org/10.1101/2025.04.28.651001)
