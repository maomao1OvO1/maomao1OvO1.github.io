// ============================================================================
// 文件：weather.js
// 用途：网页上的「天气小部件」前端脚本。负责展示当前城市天气，并提供两类交互：
//       1) 自动加载：优先用浏览器 localStorage 里保存的手动城市；没有则用公开 IP 定位接口
//          按当前访客的公网 IP 找城市；拿不到城市时不猜默认值，直接请访客自己输入；
//       2) 手动修改："修改城市" 输入框通过 Open-Meteo 的地理编码接口把城市名
//          转成经纬度，保存到 localStorage 后重新获取天气；"用 IP 获取天气"
//          按钮则清空手动保存、回到按 IP 定位。
// 数据来源（均为无需密钥的公开接口）：
//       - 天气数据：Open-Meteo 天气预报 API（api.open-meteo.com）
//       - 位置定位：ip.sb / ipwhois.app / ipwho.is / ipinfo.io 多源降级（见 ipLocate）
//       - 城市查询：Open-Meteo 地理编码接口（geocoding-api.open-meteo.com/v1/search）
// 被谁引用：由对应的 HTML 页面通过 <script src="weather.js"></script> 引入。
// 注意：本文件调用的是公开免密钥接口，不含任何密钥/令牌值。
// 核心逻辑流程：
//       读缓存 → 有城市吗？有→直接取天气；无→按 IP 反查城市再取天气
//       用户是否点了"修改城市"？→ 城市名→经纬度→保存→取天气
//       用户是否点了"用 IP 获取"？→ 按 IP 反查→取天气→清除手动保存
//
// 【新手补充：加载方式、依赖与修改注意】
//   - 实际由 index.html 的 js/home/04-lazy-load-weather-tokens.js 在 window load 后动态注入（不是首屏同步加载）；
//     脚本一执行就会自己读缓存并发请求，没有 init 函数。因为注入时 DOM 已就绪，直接按 id 找元素是安全的。
//   - 依赖 DOM id：weather-location（地点标题）、weather-info（温度湿度/失败提示）、city-input（城市输入框）、
//     change-city（修改城市按钮）、use-ip-weather（回到 IP 定位按钮）。依赖浏览器 localStorage、fetch、
//     可选 AbortController；不依赖本站后端或密钥。
//     【2026-12-27 注】另外依赖 site-icons.js 暴露的全局 MMIcon.set（页面需先加载它）：本文件所有地点/天气文字
//     都经它转义并换原创图标；若 MMIcon 缺失，这些赋值会抛错，属于必须的加载依赖（原清单漏列）。
//   - 主要流程：脚本顶层判断本地是否已有完整的城市/经纬度 → 有就直接 getWeather，没有就 ipLocate 后 getWeather；
//     两个按钮分别处理“城市名→地理编码→保存→展示”和“清掉手动城市→IP 定位→展示”。
//   - 主题/样式：本文件只把纯文本写进 textContent，不写颜色、主题类或 innerHTML；亮色/暗色都由引用页 CSS 负责。
//     页面用 textContent 展示接口数据可避免把返回的 HTML 当标签执行，后续不要为了加粗/排版改回 innerHTML。
//   - 隐私：选城市时会把城市名/经纬度保存到当前浏览器 localStorage（换设备不会同步）；IP 定位会直接请求第三方
//     公开接口，对方能看到访客的公网 IP。这里没有本站中转，也不保存完整 IP。
//   - 注意：文件是普通脚本而非模块，let 声明与函数处在全局作用域；不要在没有对应 DOM 的页面重复加载。
//     修改后同步引用页的 `?v=`（04 延迟加载器当前写 weather.js?v=6）与站点缓存版本。
// ============================================================================

// ===== 读取保存城市 =====
// 页面一打开就从 localStorage 读取用户上次手动保存的城市信息。
// localStorage 的键固定为 "city"(城市名) / "lat"(纬度) / "lon"(经度)。
// 这三个值可能是字符串，也可能因为从未保存而返回 null。
// 只在本文件开头读一次；页面打开后再改城市，刷新前这三个 saved* 内存变量不会跟着更新（按钮流程直接用新坐标）。
// 注意 localStorage / fetch 等浏览器 API 在此假定可用；隐私模式禁存储时的异常没有被这里捕获，属原样保留。

let savedCity = localStorage.getItem("city");   // 读取上次保存的城市名
let savedLat = localStorage.getItem("lat");     // 读取上次保存的纬度
let savedLon = localStorage.getItem("lon");

// ===== 2026-12-26 第六轮：IP 定位只认真实返回的城市名，并给人看的城市名做常见中文显示 =====
// 过去某个定位源缺 city 时会硬塞「北京」，容易把猜出来的城市当成事实；现在缺城市名就换下一个源，全部失败则引导访客自己填。
// 常见英文城市名只在显示层本地化（不改经纬度、不写缓存、不把东京等任何城市当默认值）；未收录的城市原样展示接口返回的名称。
const CITY_NAMES_ZH = {
    tokyo: "东京", osaka: "大阪", kyoto: "京都", nagoya: "名古屋", fukuoka: "福冈", sapporo: "札幌",
    seoul: "首尔", busan: "釜山", singapore: "新加坡", bangkok: "曼谷", "kuala lumpur": "吉隆坡",
    "hong kong": "香港", macau: "澳门", taipei: "台北", kaohsiung: "高雄",
    beijing: "北京", shanghai: "上海", guangzhou: "广州", shenzhen: "深圳", hangzhou: "杭州", chengdu: "成都",
    london: "伦敦", paris: "巴黎", berlin: "柏林", frankfurt: "法兰克福", amsterdam: "阿姆斯特丹",
    "new york": "纽约", "los angeles": "洛杉矶", "san francisco": "旧金山", "san jose": "圣何塞", chicago: "芝加哥", dallas: "达拉斯", ashburn: "阿什本", toronto: "多伦多",
    sydney: "悉尼", melbourne: "墨尔本", mumbai: "孟买", delhi: "德里", dubai: "迪拜"
};
// 把接口返回的城市名清掉首尾空白并映射到常见中文写法；参数不是字符串时返回空串，调用方据此换源。
function localizeCityName(name){
    if(typeof name !== "string") return "";
    var trimmed = name.trim();
    if(!trimmed) return "";
    return CITY_NAMES_ZH[trimmed.toLowerCase()] || trimmed;
}

// 把任意定位源的 JSON 归一成 {city, latitude, longitude}；缺真实城市名或坐标无效就抛错，让 ipLocate 尝试下一家。
function readIpLocation(d){
    var city = localizeCityName(d && d.city);
    var lat = Number(d && d.latitude), lon = Number(d && d.longitude);
    if(!city) throw new Error("定位接口没有返回城市名");
    if(!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("定位接口返回的坐标无效");
    return { city: city, latitude: lat, longitude: lon };
}

// IP 定位彻底失败时的统一兜底：不显示 Tokyo/北京 等假定城市，明确告诉访客可以自己输入。
// 初始化自动定位和手动点「用当前网络定位」失败都会调用它，因此标题不会卡在「正在获取位置…」。
function showCityPrompt(){
    // 第二阶段：地点/温度/湿度/天气状况的 emoji 前缀统一由 MMIcon.set 输出为原创软陶徽章；
    // 内部先转义普通文字，所以城市名、接口数字仍按纯文本显示，防注入边界与原 textContent 相同。
    MMIcon.set(document.getElementById("weather-location"), "📍 没认出你的城市");
    document.getElementById("weather-info").textContent = "直接输入城市名，就能查到那儿现在的天气。";
}
     // 读取上次保存的经度
     // 【2026-12-27 注】上面这行“读取上次保存的经度”是位置错位的旧注释：它描述的是文件开头
     // savedLon = localStorage.getItem("lon") 那一行，逻辑上应属于那里，并不是 showCityPrompt 的说明。
     // 按要求保留原文与位置不动；读代码时请以上方 savedCity/savedLat/savedLon 三行为准。


// ============================================================================
// getWeather(city, lat, lon)：核心函数——根据经纬度拉取当地天气并渲染到页面。
// 参数说明：
//   city  城市名（字符串），只用于顶部标题展示，如 "北京"；
//   lat   纬度，正数北纬、负数南纬，作为 Open-Meteo 查询参数 latitude；
//   lon   经度，正数东经、负数西经，作为 Open-Meteo 查询参数 longitude。
// 调用时机：页面加载完成、用户手动改城市、用户点"用 IP 获取"时都会调用。
// 返回值：undefined（不返回 fetch 的 Promise），下方链式回调才负责渲染。
// 副作用：先把地点标题改成 "📍 city"；向 Open-Meteo 发一次跨域 GET；把天气/错误文字写入 #weather-info，
//         并用 console.log 打印返回数据/错误。函数内部用 .catch 收敛整条 Promise 链的失败，不向上抛出。
// 注意：经纬度是定位接口/地理编码返回后直接拼进 URL 的，没有在这里再做范围校验；显示值使用 MMIcon.set（转义后输出图标+文字）。
// ============================================================================
function getWeather(city, lat, lon){

    // 把传入的城市名显示在页面标题处（📍 前缀是定位图标）
    // 显示层使用中文城市名（例如 Tokyo → 东京），经纬度仍来自调用方传入的定位/手动选择结果。
    MMIcon.set(document.getElementById("weather-location"), "📍 " + localizeCityName(city));

     // -------------------- 第一步：发天气请求 --------------------
     // Open-Meteo 免费天气预报接口，不需要密钥。
     // 参数逐个说明：
     //   latitude / longitude —— 由调用方传入的目标地点经纬度；
     //   current = temperature_2m,weather_code,relative_humidity_2m
     //     表示只取"当前时刻"这几项数据：
     //       temperature_2m      地表 2 米高的温度（℃）；
     //       weather_code        WMO 天气现象代码（整数，下面 switch 会解释）；
     //       relative_humidity_2m 地表 2 米高的相对湿度（%）。
     // 该接口默认返回 JSON。这里用模板字符串把变量嵌入 URL。
     // 模板字符串（反引号）里的 ${lat}、${lon} 会替换成具体值；此处不是 HTML，也不会写进页面。
     // 不检查 HTTP 状态（例如 429 限流）就直接按 JSON 解析：若返回非 JSON，由下面的 catch 显示失败。
     fetch( `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m`
)

    // 第一步完成：把响应体解析成 JS 对象（Promise 链）
    // 回调参数 response 是 fetch 返回的 Response 对象；response.json() 返回 Promise，失败（非 JSON/网络中断）进 catch。
    .then(response => response.json())


    // -------------------- 第二步：处理返回的天气数据 --------------------
    .then(data => {
        // 回调参数 data：Open-Meteo 返回的已解析对象，形如 { current: { temperature_2m, weather_code, relative_humidity_2m }, ... }。
        // 如果接口报错返回缺少 current 的对象，下一行会抛 TypeError，并被最下方 catch 接住，不会卡在“正在获取”。

        // 控制台打印完整数据，便于调试（不产生副作用）
        console.log("天气数据:", data);

        // 从返回体 data.current 里取当前时刻的几项数值
        // data 是接口返回的 JSON 对象；.current 是当前天气子对象
        let temp = data.current.temperature_2m;          // 当前温度（℃）
        let code = data.current.weather_code;            // WMO 天气现象代码
        let humidity = data.current.relative_humidity_2m; // 当前相对湿度（%）

        // 先用空字符串占位，下面 switch 会按天气码填入对应的中文文案
        let weatherText = "";

        // -------------------- 第三步：把天气码翻译成中文 --------------------
        // WMO 天气现象代码（World Meteorological Organization 规定的标准码表）。
        // 值不同代表不同的天气现象，这里逐个映射成带 emoji 的中文描述。
        // switch 用严格相等比较：只有接口给出的数字代码与 case 完全相同才命中；case 51/53/55 共享一句“毛毛雨”，
        // 不细分强度是为了卡片简洁。新增/变更类别时保留 default 兜底，避免未知代码让结果出现空白。
        switch(code){

            case 0:                // 0：晴，天空基本没有云
                weatherText = "☀️ 晴天";
                break;

            case 1:                // 1：以晴为主，少量云
                weatherText = "🌤 主要晴朗";
                break;

            case 2:                // 2：局部多云，云量中等
                weatherText = "⛅ 局部多云";
                break;

            case 3:                // 3：阴天，云层几乎盖满天空
                weatherText = "☁️ 阴天";
                break;

            case 45:               // 45：雾
            case 48:               // 48：雾凇雾（带结霜的雾）
                weatherText = "🌫 雾";
                break;

            case 51:               // 51：小毛毛雨
            case 53:               // 53：中等毛毛雨
            case 55:               // 55：大毛毛雨
                weatherText = "🌦 毛毛雨";
                break;

            case 56:               // 56：轻冻毛毛雨
            case 57:               // 57：重冻毛毛雨
                weatherText = "🧊 冻雨";
                break;

            case 61:               // 61：小雨
            case 63:               // 63：中雨
            case 65:               // 65：大雨
                weatherText = "🌧 下雨";
                break;

            case 66:               // 66：轻冻雨
            case 67:               // 67：重冻雨
                weatherText = "🧊 冻雨";
                break;

            case 71:               // 71：小雪
            case 73:               // 73：中雪
            case 75:               // 75：大雪
                weatherText = "❄️ 下雪";
                break;

            case 77:               // 77：雪粒（细小冰晶）
                weatherText = "🌨 雪粒";
                break;

            case 80:               // 80：轻度阵雨
            case 81:               // 81：中度阵雨
            case 82:               // 82：重度阵雨
                weatherText = "🌧 阵雨";
                break;

            case 85:               // 85：轻度阵雪
            case 86:               // 86：重度阵雪
                weatherText = "❄️ 阵雪";
                break;

            case 95:               // 95：雷雨（可能有冰雹）
                weatherText = "⛈ 雷雨";
                break;

            case 96:               // 96：雷雨伴小冰雹
            case 99:               // 99：雷雨伴大冰雹
                weatherText = "⛈⚡ 雷雨伴冰雹";
                break;

            default:               // 未在上面列出的其它代码：给一个兜底文案
                weatherText = "🌍 未知天气";

        }



        // 渲染只用已取出的数值 + 固定中文文案；温度/湿度仍是接口原始数值（不做四舍五入）。
        // MMIcon.set 会转义所有文字，只把固定天气/温度/湿度符号换成原创图，接口数字、城市名不会当 HTML 解析。
        MMIcon.set(document.getElementById("weather-info"),
            weatherText + " · 🌡 温度: " + temp + "℃ · 💧 湿度: " + humidity + "%");
    })


    .catch(error => {
        // 错误回调参数 error：网络中断、CORS 拒绝、限流返回非 JSON、data.current 缺失等都会走到这里。
        // 只把失败原因记到控制台；页面显示通用提示，不把底层错误堆栈暴露成用户文案。地点标题不回滚，仍是本次请求的城市。

        console.log("天气获取失败:", error);

        document.getElementById("weather-info").textContent =
            "暂时没查到这里的天气，稍后再试一次。";

    });


}




// 有保存城市
// 顶层自动启动：只要 city、lat、lon 三个本地值都非空，就直接按保存坐标取天气。
// 用“三个都真值”判断而非分别校验格式：这是旧有逻辑；缺任一项就整体走下方 IP 分支（残留的单独键仍留在存储里）。
// 注意这个 if 还依赖 ipLocate 的函数声明提升，函数虽写在后面，调用时已经可用。

if(savedCity && savedLat && savedLon){

    getWeather(
        savedCity,
        savedLat,
        savedLon
    );

}


// 没保存，使用IP
// 首次访问/未保存完整城市：先按公网 IP 定位，成功后再展示天气；不会把 IP 定位城市写回城市缓存。

else{

    ipLocate()

    .then(location => {
        // 回调参数 location：ipLocate 已挑好的 {city, latitude, longitude}，不是原始 Response，勿再调用 .json()。
        // 这里没有 return getWeather(...)：天气请求的成败由 getWeather 自己的 catch 处理，不会触发外层定位失败的 catch。

        getWeather(
            location.city,
            location.latitude,
            location.longitude
        );

    })

    .catch(error => {
        // 回调参数 error：四个定位源全部失败后的通用异常；记录原因，并把地点/天气两处都改为手动输入引导。

        console.log("IP定位失败:", error);

        showCityPrompt();

    });

}



// ===== IP 定位（2026-09-14 重写：多源降级 + 超时；任一源可用即可，全挂才报错）=====
// 背景：ipapi.co 返 403 → 改 ipwho.is（会被限流 429）→ 备 ipinfo.io（429 / CORS 拒绝）。
//       单点必然挂，故改 4 级降级链，每级 6 秒超时；全挂则 reject，由调用方提示手动输入城市。
// 注意：本函数 resolve 的是「已解析好的对象」{city, latitude, longitude}，调用方不要再 .json()。
// 返回值：Promise；成功 resolve 上述对象，四个源都失败（含超时、HTTP 错误、JSON 解析错误、字段无效）时 reject 一个 Error。
// 副作用：按顺序逐一向第三方位置接口发 GET 请求，并可能打印浏览器自身的网络错误；不改 DOM、不写 localStorage。
// 每尝试新源前不并行，只有上一源失败才发下一源，避免一次打开把四家接口都请求一遍；任何一源成功即停止。
function ipLocate(){
    // 顺序 = 实测可用性排序（2026-09-14 浏览器实测：ip.sb 可用；ipwho.is 间歇 429；
    //   ipwhois.app 带 Origin 时 403；ipinfo.io 常被 CORS 拦 → 后者一律留作兜底）
    // 每个元素：url 是接口地址；pick(d) 接收已解析 JSON（d），成功返回统一的 {city,latitude,longitude}，数据无效就 throw。
    // 坐标统一转成数字；每个源都必须同时给出真实城市名与有效经纬度，缺一个就换下一源。
    // 不再用 region 或固定城市名充当定位结果：全部失败时由 showCityPrompt 请访客自己选城市。
    var sources = [
        // 源 1：ip.sb 的 /geoip；实测优先。d.latitude / d.longitude 是真值条件的一部分，0 会被当作没取到。
        // +d.latitude 是一元加号：把接口常见的字符串坐标转成 Number，后续直接拼进天气 URL。
        // 【2026-12-27 注】上面两行是旧实现说明：现在 pick 统一调用 readIpLocation(d)，内部用 Number(d.latitude) 转数值，
        // 再检查 isFinite 与范围（|lat|<=90、|lon|<=180）。纬度 0（赤道）或经度 0（本初子午线）是合法坐标，
        // 不会被当成“没取到”；只有缺失/非数字（NaN）或超范围才抛错并换下一源。代码里并不存在一元加号 +d.latitude。
        { url: "https://api.ip.sb/geoip", pick: function(d){ return readIpLocation(d); } },
        // 源 2：ipwhois.app/json/，字段布局与源 1 相同，但历史上带 Origin 会 403、运行时可能限流。
        { url: "https://ipwhois.app/json/", pick: function(d){ return readIpLocation(d); } },
        // 源 3：ipwho.is，额外要求 success !== false（若显式标注失败就不是可用结果），不能把错误响应里的数字当坐标。
        { url: "https://ipwho.is/", pick: function(d){
            if(!d || d.success === false) throw new Error("ipwho.is 数据无效");
            return readIpLocation(d);
        }},
        // 源 4：ipinfo.io/json 返回的是 loc: "纬度,经度" 字符串，没有独立经纬度字段，所以 split(",") 后 parseFloat。
        // 只判逗号分段长度是否为 2、没有判 NaN / 范围；格式异常时 parseFloat 可能得到 NaN，这是原逻辑的边界。
        // 【2026-12-27 注】上面两行是旧说明：现行代码把 loc[0]/loc[1] 交给 readIpLocation()，由它用 Number() 转数值并
        // 校验 isFinite 与经纬度范围；NaN 或超范围会抛错，由 attempt 的 catch 换下一源（全部失败则 reject）。这里并不
        // 调用 parseFloat，split 只检查分段数是否为 2，真正的格式/范围兜底在 readIpLocation()。
        { url: "https://ipinfo.io/json", pick: function(d){
            var loc = String((d && d.loc) || "").split(",");
            if(loc.length !== 2) throw new Error("ipinfo.io 数据无效");
            return readIpLocation({ city: d.city, latitude: loc[0], longitude: loc[1] });
        }}
    ];
    // 递归尝试第 i 个定位源（i 从 0 起）。参数 i：sources 数组下标；返回值：Promise（成功为统一位置对象，越界即 reject）。
    // 副作用：fetch、设 6 秒定时器、失败时递归请求下一源。每次调用创建独立 AbortController/计时器，互不干扰。
    function attempt(i){
        // 已经试到数组末尾说明所有源都失败，统一 reject；调用方据此显示“定位失败”的提示。
        if(i >= sources.length) return Promise.reject(new Error("所有 IP 定位服务都不可用"));
        var src = sources[i], ctl = null, timer = null;
        // AbortController 是现代浏览器取消 fetch 的标准接口。老浏览器没有就跳过超时包装，只用 fetch 自身失败兜底，
        // 不因缺这个 API 让整个定位不可用。6 秒是每一级的上限，四级最坏可等约 24 秒，所以逐级降级不等于无限等待。
        if(typeof AbortController === "function"){
            ctl = new AbortController();
            timer = setTimeout(function(){ try { ctl.abort(); } catch(e){} }, 6000);
        }
        // 把 signal 交给 fetch，6 秒到点 abort 会让 fetch 拒绝，进而进入下面 catch 换下一个源；不支持时传 undefined 用默认请求。
        return fetch(src.url, ctl ? { signal: ctl.signal } : undefined)
        // 这一层回调参数 r 是 Response：非 2xx 当失败抛错，否则解析 JSON；不能让 429/403 的错误 JSON 被拿去当坐标。
        .then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        // 这一层回调参数 d 是已解析 JSON：成功拿到数据后先清掉超时器（否则之后还可能误 abort），再交给 src.pick 校验/归一化。
        // pick 内部 throw（数据无效）同样会落入 catch，继续下一个源。
        .then(function(d){ if(timer) clearTimeout(timer); return src.pick(d); })
        // 统一失败回调（参数未使用）：超时、HTTP、解析、选源异常都清计时器并换下一源；只有最后的 attempt 返回的 reject 才冒到调用方。
        // 这里吞掉失败原因、换源重试，所以排查哪个源挂了要在开发者工具 Network 面板看，而不是靠控制台报错。
        .catch(function(){ if(timer) clearTimeout(timer); return attempt(i + 1); });
    }
    // 启动降级链；返回值一路透传最终成功或失败的结果。
    return attempt(0);
}

// ===== 手动修改城市 =====

// 顶层缓存“修改城市”按钮；其他页面没有这个控件时为 null，下面的 if 保证不会因缺少控件报错。
let changeCityBtn = document.getElementById("change-city");


if(changeCityBtn){

    // 点击“修改城市”处理函数。无参数、无显式返回值；事件对象由 onclick 传入但没用到。
    // 副作用：可能 alert；请求 Open-Meteo 地理编码与（多次）天气接口；保存 city/lat/lon 到 localStorage；改地点/天气文字。
    changeCityBtn.onclick = function(){

        // 读取 #city-input 当前值并去掉首尾空白；只输空格不算城市名。
        let city = document.getElementById("city-input").value.trim();


        if(city === ""){

            alert("先输入城市名，比如「上海」或「杭州」");

            return;

        }


        // 地理编码接口把访客输入的城市名转成经纬度；count=1 取最匹配的一条，language=zh 尽量返回中文地名。
        // 2026-12-26：用 encodeURIComponent 正确处理带空格/特殊字符的城市名（例如 New York）。
        fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh`
        )


        .then(response => response.json())
        // 上一行回调参数 response：Response，只解析 JSON、未检查 response.ok；地理编码链也没有 .catch，网络/CORS/解析失败会成为未处理的 rejection。
        // 【2026-12-27 注】“没有 .catch”是旧说明：本链末尾（本文件靠后的 .catch(function(error){...})）挂着统一失败回调，
        // 会 console.warn("城市查询失败:", error) 并把 #weather-info 改成网络重试提示；它同时接住解析失败和回调内抛错。
        // “只解析 JSON、未检查 response.ok”仍然成立：HTTP 报错若返回 JSON，会因没有 results 走“没找到这个城市”提示。


        .then(data => {
            // 回调参数 data：地理编码的 JSON；成功时 results 是数组，每项含 name、latitude、longitude 等。

            // 只判 !data.results 的真假：没有 found 时提示换名；若返回空数组 [] 仍为真，下面 results[0] 会 undefined 并抛错，
            // 没有走到 catch。此边界按原文保留，补注释不改查城流程。
            // 【2026-12-27 注】上面这段是旧说明：紧接着的 if 条件实际写的是 !data.results || !data.results.length，
            // 空数组 [] 会被 !data.results.length 拦下并弹出“没找到这个城市，换个名字试试。”，不会执行 results[0] 而抛错。
            if(!data.results || !data.results.length){

                alert("没找到这个城市，换个名字试试。");

                return;

            }


            let place = data.results[0];

            // 先用接口返回的规范地名更新标题；随后把名称/坐标保存，下次刷新就能直接按保存坐标查天气（不必再次地理编码）。
            // localStorage 只能存字符串，数字坐标写入时会自动转成字符串，读取时再原样拼进请求 URL。
            MMIcon.set(document.getElementById("weather-location"), "📍 " + place.name);

// 保存用户选择的城市

localStorage.setItem(
    "city",
    place.name
);

localStorage.setItem(
    "lat",
    place.latitude
);

localStorage.setItem(
    "lon",
    place.longitude
);

            // 下面这段 fetch 是原文件就有的嵌套请求：只带 current=temperature_2m，没有设置 .then/.catch，也没有把返回值赋给变量，
            // 所以响应被丢弃，不会用于渲染（渲染由稍后的 getWeather 再请求完整温度/天气码/湿度）。它会造成一次多余的天气请求，
            // 但删掉或合并属于行为改动，不在注释任务里处理；先讲清楚避免新手误以为这段结果影响了页面。
            fetch(
                `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m`
            )


            .then(response => response.json())

            // 接着又写了一遍相同的 city/lat/lon，覆盖为同样的值；这是原文件的重复持久化代码，不影响结果，本次只说明不删除。

// 保存用户选择的城市

localStorage.setItem(
    "city",
    place.name
);

localStorage.setItem(
    "lat",
    place.latitude
);

localStorage.setItem(
    "lon",
    place.longitude
);

// 真正负责界面更新的是这次 getWeather 调用：它内部会再发带 weather_code、相对湿度的 Open-Meteo 请求，
// 成功/失败结果由 getWeather 自己写入 DOM。这里不再等待它的网络完成，所以标题会先显示规范地名，天气稍后才更新。
// 另外：整个地理编码 Promise 链到此处就结束，没有 catch；点击期间的重复点击/请求顺序也没有加锁，保留原逻辑。
// 更新天气

getWeather(
    place.name,
    place.latitude,
    place.longitude
);

        }).catch(function(error){
            // 地理编码失败时给出自然提示，不改已保存的城市缓存，访客可直接重试。
            console.warn("城市查询失败:", error);
            document.getElementById("weather-info").textContent = "暂时没查到这个城市，检查网络后再试一次。";
        });


    };

}




// ===== 使用IP获取天气 =====

// 顶层缓存“回到 IP 定位”按钮；没有该 DOM 时跳过，避免其他复用页面报错。
let ipWeatherBtn = document.getElementById("use-ip-weather");


if(ipWeatherBtn){

    // 点击“用 IP 获取天气/定位”处理函数。无参数、无显式返回值；副作用：改地点/天气文字、清手动城市缓存、发定位和天气请求。
    // 顺序是先进入等待文案，再 ipLocate；定位成功后调用 getWeather，最后删除 localStorage 的三个手动城市键。
    ipWeatherBtn.onclick = function(){

        // 立即给用户正在定位的反馈；后面 ipLocate 全部失败时由 showCityPrompt 同时恢复标题和说明，不再卡在等待文案。
        MMIcon.set(document.getElementById("weather-location"), "📍 正在按网络找你的城市…");
        document.getElementById("weather-info").textContent = "正在准备天气…";


        ipLocate()

        .then(location => {
            // 回调参数 location：ipLocate 返回的统一位置对象（已解析，不是 Response）。getWeather 立即返回 undefined，不等它写完 DOM。

            getWeather(
                location.city,
                location.latitude,
                location.longitude
            );


            // 清除手动保存城市
            // 删除三者后，下次刷新就没有完整缓存，会重新按 IP 定位。这里不需要先取消旧请求：getWeather 已经拿到参数值，不依赖存储。
            // 顺序上先调用 getWeather、再 removeItem，两者不会冲突；定位失败时不会清缓存，旧城市仍留到下次刷新（现状保留）。

            localStorage.removeItem("city");
            localStorage.removeItem("lat");
            localStorage.removeItem("lon");


        })


        .catch(error => {
            // 回调参数 error：仅定位链失败；天气获取失败不会冒到这里。统一给出自然的手动选择提示。

            console.log("IP定位失败:", error);

            showCityPrompt();

        });


    };

}
