## TC-BP-03 Jenkinsfile 注入段解析模拟（与 Groovy 正则同式）

- 正例 brand.env → 解析出 5 项: ['VITE_BRAND_APP_NAME', 'VITE_BRAND_TITLE_ZH', 'VITE_BRAND_TITLE_EN', 'VITE_BRAND_EYEBROW', 'VITE_BRAND_UNIVERSITY']
- 含 VITE_BRAND_APP_NAME → 通过(注入)
- 负例（缺 APP_NAME）→ 解析出 ['VITE_BRAND_TITLE_ZH'] → Jenkinsfile error('品牌包 … 未解析到 VITE_BRAND_APP_NAME') ✅ 符合防呆预期
