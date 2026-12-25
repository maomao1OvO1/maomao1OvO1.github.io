# 极简 Android 二进制 AXML 解析器（只取 manifest 的 versionCode / versionName / package）
# 用途：审计 APK 版本号，只读，不依赖任何第三方库
# 运行方式：python axml_probe.py <APK 路径>；路径由 sys.argv[1] 传入（相对当前 cwd），没有默认文件，不接收其它选项。
# 工作方式：zipfile 只读打开 APK → 读其中的 AndroidManifest.xml（Android 编译后的二进制 AXML，不是普通 XML）→
# 解析字符串池和 START_TAG 的属性 → 打印 manifest 的 package/versionCode/versionName 与 uses-sdk 的 minSdk/targetSdk。
# 脚本不写 APK、不改 manifest，也没有显式 close（依赖进程退出）；本任务只读源码加中文注释，不运行它去扫描任何 APK。
import zipfile, struct, sys

def parse_axml(data):
    # 纯函数式解析核心：data 是 manifest 的原始 bytes，返回 (strings, out)。strings 是字符串池按索引排列的列表；
    # out 是 [(标签名, {属性名: 值}), ...]，按文档遇到各 START_TAG 的顺序加入。只读 data，无文件/标准输出副作用。
    # 缺省容错是 decode(..., 'replace')；结构不符合的魔数/池标签则用 assert 抛异常，调用方没有捕获，会直接终止程序。
    # 文件头：0x00080003 magic + 文件大小
    assert struct.unpack('<I', data[0:4])[0] == 0x00080003, 'not AXML'
    # 字符串池
    # AXML 用 chunk 串联组织：每个 chunk 开头通常是 uint16 类型 + uint16 头长 + uint32 chunk 大小（本处只解前 8 字节）。
    # 文件头之后第 8 字节是字符串池，必须为 0x0001；大小端统一按 little-endian。hdr_size 解包但本脚本没用来定字段偏移。
    off = 8
    tag, hdr_size, chunk_size = struct.unpack('<HHI', data[off:off+8])
    assert tag == 0x0001, 'no string pool at 8, got 0x%04x' % tag
    scount, style_count, flags, sstart, stotal = struct.unpack('<IIIII', data[off+8:off+28])
    # scount/字符串数量；style_count 是样式块数量，这里解析版本不读样式；sstart 是字符串数据相对池头的偏移；
    # stotal 是池内字符串字节数。flags 的 bit 8（UTF8_FLAG）决定每项字符串的编码是 UTF-8 还是 UTF-16LE。
    # 这是 Android 字符串池的编码约定，不是读取 Python 源文件或终端编码；两种分支都只取 scount 条。
    utf8 = bool(flags & (1 << 8))
    # 紧接在池头与字段后的 scount 个 uint32 是字符串起始偏移表；每个 o 相对于 base=池起始+sstart，逐条找字符串数据。
    offsets = struct.unpack('<%dI' % scount, data[off+28:off+28+4*scount])
    base = off + sstart
    strings = []
    for o in offsets:
        p = base + o
        if utf8:
            # utf8：先 u8 字符数(可能两字节)，再 u8 字节数(可能两字节)，再数据
            # 先读“字符数”但只用来越过这个长度字段（本函数不用它截取），第二项 n/m 才是实际字节数，用于切片。
            # 两个变长长度都以最高位 0x80 作续字节标志：已有一个低 7 位先左移8再拼下一字节，不是 UTF-8 多字节码点解码。
            # 最后按 UTF-8 解码 m 字节并 replace 非法序列；数据尾部的 NUL 不在 m 切片里。
            n = data[p]; p += 1
            if n & 0x80: n = ((n & 0x7f) << 8) | data[p]; p += 1
            m = data[p]; p += 1
            if m & 0x80: m = ((m & 0x7f) << 8) | data[p]; p += 1
            strings.append(data[p:p+m].decode('utf-8', 'replace'))
        else:
            # UTF-16 分支：先读 uint16 字符数；若最高位 0x8000 置位，则是“长长度”，低15位左移16再拼随后的 uint16。
            # 每字符两字节，按 UTF-16LE 解码 2*n 字节并 replace 非法片段；同样不用这个长度做外部输出，只切片。
            n = struct.unpack('<H', data[p:p+2])[0]; p += 2
            if n & 0x8000: n = ((n & 0x7fff) << 16) | struct.unpack('<H', data[p:p+2])[0]; p += 2
            strings.append(data[p:p+2*n].decode('utf-16-le', 'replace'))
    # 遍历后续 chunk 找 START_TAG，读属性
    # 从池起始 + chunk_size 越过整个字符串池（也越过其样式数据），后续资源 ID 等非 START_TAG chunk 直接按 cs 跳过。
    # 循环只保证有 8 字节 chunk 头；未整体校验 cs 不越界，遇到 cs==0 立即 break 避免不前进。START_TAG 类型常量为 0x0102。
    p = off + chunk_size
    out = []
    while p + 8 <= len(data):
        t, hs, cs = struct.unpack('<HHI', data[p:p+8])
        if t == 0x0102:  # START_TAG
            # AXML 的 START_TAG 节点：前 8 字节是通用块头，随后 ns/name（本脚本把 ns 作为有符号解包只取 name_i）；
            # 本脚本直接从固定偏移 p+28 取 uint16 属性个数，p+36 作为 20 字节属性的起算点（前面是 START_TAG 定长头）。
            # 所以它只适用于这份旧版 Android 生成的二进制结构，不按 hdr_size 自适应，也不是能解析任意 XML 的通用器。
            ns_i, name_i = struct.unpack('<iI', data[p+16:p+24])
            attr_count = struct.unpack('<H', data[p+28:p+30])[0]
            attr_start = p + 36
            attrs = {}
            for i in range(attr_count):
                q = attr_start + i*20
                # 每个属性固定 20 字节：namespace/name 各 uint32，rawValue/typedValue.size/type/data 等为后续字段；
                # 这里把前四个按 <iiIIi 解包（a_ns 有符号、a_name 无符号、a_raw 有符号、a_type 无符号、a_data 有符号）。
                # a_type 只是读出来占位，本脚本没有按 TYPE_STRING/TYPE_INT_DEC 等类型决定如何格式化，也没有解析资源引用。
                a_ns, a_name, a_raw, a_type, a_data = struct.unpack('<iiIIi', data[q:q+20])
                # 属性名取字符串池索引 a_name，越界则标记 '?'，以免异常；a_raw==0xFFFFFFFF 表示无原始字符串，越界同样不用。
                key = strings[a_name] if a_name < len(strings) else '?'
                val = strings[a_raw] if (a_raw != 0xFFFFFFFF and a_raw < len(strings)) else a_data
                # 支持时优先显示原始字符串，否则直接用 a_data 整数，不区分它是有符号整数、布尔还是资源 ID 的编码。
                # 属性按名字写入字典，同名后写覆盖前写；并不保留 namespace 前缀或顺序，这不是完整属性结构还原。
                attrs[key] = val
            out.append((strings[name_i], attrs))
            # 追加 (标签名, attrs)；这里直接 strings[name_i]，若索引坏可能抛 IndexError（没有做 key 那样越界兜底）。
        if cs == 0: break
        p += cs
    return strings, out

# 以下为命令行入口（模块被导入时也会执行）：apk 是第一个位置参数；ZipFile 在读方式下打开，z.read('AndroidManifest.xml')
# 返回压缩包中 manifest 的字节串。无写操作；若路径/参数缺失或 manifest 缺失会让异常直接抛出，本原型没有 try/except。
apk = sys.argv[1]
z = zipfile.ZipFile(apk)
strings, tags = parse_axml(z.read('AndroidManifest.xml'))
# 遍历解析出的全部开始标签，只打印关心的字段；manifest 根标签给包名/版本，uses-sdk 标签给系统 API 范围，其余标签仅忽略。
# 缺失属性时 attrs.get 输出 None。版本号可能是数值/字符串由 decode 分支和原始值决定，这里是审计辅助输出，不是安装或校验器。
for name, attrs in tags:
    if name == 'manifest':
        print('package       =', attrs.get('package'))
        print('versionCode   =', attrs.get('versionCode'))
        print('versionName   =', attrs.get('versionName'))
    if name in ('uses-sdk',):
        print('minSdk        =', attrs.get('minSdkVersion'))
        print('targetSdk     =', attrs.get('targetSdkVersion'))
