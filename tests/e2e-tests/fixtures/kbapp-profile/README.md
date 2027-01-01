# kbapp-profile 夹具

- `prefs-normal.json`：正常偏好载荷（avatar data URL / timezone Asia/Shanghai / language zh / color_schema dark），用于 Go handler 单测与本地 PATCH 冒烟（合法用例）。
- `avatar-1x1.png`：1x1 PNG（有效图片，用于头像上传/校验参考）。
- 异常载荷在测试代码内联构造（非法时区、超 256KiB avatar、身份字段等），不落独立文件。
