'use strict';

var loginQR = require('./apis/loginQR.cjs');
var login = require('./apis/login.cjs');
var context = require('./context.cjs');
var utils = require('./utils.cjs');
var toughCookie = require('tough-cookie');
var ZaloApiError = require('./Errors/ZaloApiError.cjs');
var update = require('./update.cjs');
var apiVersion = require('./apiVersion.cjs');
var apis = require('./apis.cjs');

class Zalo {
    constructor(options = {}) {
        this.options = options;
        this.enableEncryptParam = true;
    }
    parseCookies(cookie) {
        const cookieArr = Array.isArray(cookie) ? cookie : cookie.cookies;
        cookieArr.forEach((e, i) => {
            if (typeof e.domain == "string" && e.domain.startsWith("."))
                cookieArr[i].domain = e.domain.slice(1);
        });
        const jar = new toughCookie.CookieJar();
        for (const each of cookieArr) {
            try {
                const cookieObj = toughCookie.Cookie.fromJSON(Object.assign(Object.assign({}, each), { key: each.key || each.name }));
                if (cookieObj) {
                    const domain = cookieObj.domain || "chat.zalo.me";
                    const url = `https://${domain.startsWith(".") ? domain.slice(1) : domain}`;
                    jar.setCookieSync(cookieObj, url);
                }
            }
            catch (error) {
                utils.logger({
                    options: {
                        logging: this.options.logging,
                    },
                }).error("Failed to set cookie:", error);
            }
        }
        return jar;
    }
    validateParams(credentials) {
        if (!credentials.imei || !credentials.cookie || !credentials.userAgent) {
            throw new ZaloApiError.ZaloApiError("Missing required params");
        }
    }
    async login(credentials) {
        const ctx = context.createContext(this.options.apiType, this.options.apiVersion);
        Object.assign(ctx.options, this.options);
        return this.loginCookie(ctx, credentials);
    }
    async loginCookie(ctx, credentials) {
        var _a, _b, _c, _d;
        await update.checkUpdate(ctx);
        this.validateParams(credentials);
        ctx.imei = credentials.imei;
        ctx.cookie = this.parseCookies(credentials.cookie);
        ctx.userAgent = credentials.userAgent;
        ctx.language = credentials.language || "vi";
        const isValid = (value) => Number.isInteger(value) && value > 0;
        const hasApiType = isValid(this.options.apiType);
        const hasApiVersion = isValid(this.options.apiVersion);
        // bad user provided value, fallback to default
        if (!hasApiType)
            ctx.API_TYPE = context.DEFAULT_API_TYPE;
        if (!hasApiVersion)
            ctx.API_VERSION = context.DEFAULT_API_VERSION;
        if (!hasApiType || !hasApiVersion) {
            const detected = await apiVersion.fetchApiVersion(ctx);
            if (detected) {
                if (!hasApiType)
                    ctx.API_TYPE = detected.apiType;
                if (!hasApiVersion)
                    ctx.API_VERSION = detected.apiVersion;
                utils.logger(ctx).info(`Zalo API type: ${ctx.API_TYPE}, version: ${ctx.API_VERSION}`);
            }
            else {
                utils.logger(ctx).warn(`Cannot detect Zalo API version, using type: ${ctx.API_TYPE}, version: ${ctx.API_VERSION}`);
            }
        }
        // Zalo Web fetches server info before the session to get the disaster recovery config (sp_mtn/bkt)
        let spMtn;
        let bkt;
        try {
            const preSessionInfo = await login.getServerInfo(ctx, { viewerKey: credentials.viewerKey });
            const drConfig = (_b = (_a = ((preSessionInfo === null || preSessionInfo === void 0 ? void 0 : preSessionInfo.setttings) || (preSessionInfo === null || preSessionInfo === void 0 ? void 0 : preSessionInfo.settings))) === null || _a === void 0 ? void 0 : _a.features) === null || _b === void 0 ? void 0 : _b.dr_config;
            if (drConfig) {
                spMtn = Number((_c = drConfig.supportMaintenance) !== null && _c !== void 0 ? _c : -1);
                bkt = Number((_d = drConfig.bucketId) !== null && _d !== void 0 ? _d : -1);
            }
        }
        catch (error) {
            utils.logger(ctx).warn("Failed to fetch pre-session server info:", error);
        }
        const loginData = await login.login(ctx, this.enableEncryptParam);
        const serverInfo = await login.getServerInfo(ctx, { spMtn, bkt, floatMenuPos: "null" });
        const loginInfo = loginData === null || loginData === void 0 ? void 0 : loginData.data;
        if (!loginData || !loginInfo || !serverInfo)
            throw new ZaloApiError.ZaloApiError("Đăng nhập thất bại");
        ctx.secretKey = loginInfo.zpw_enk;
        ctx.uid = loginInfo.uid;
        // Zalo currently responds with setttings instead of settings
        // they might fix this in the future, so we should have a fallback just in case
        ctx.settings = serverInfo.setttings || serverInfo.settings;
        ctx.extraVer = serverInfo.extra_ver;
        ctx.loginInfo = loginInfo;
        if (!context.isContextSession(ctx))
            throw new ZaloApiError.ZaloApiError("Khởi tạo ngữ cảnh thất bại.");
        utils.logger(ctx).info("Logged in as", loginInfo.uid);
        return new apis.API(ctx, loginInfo.zpw_service_map_v3, loginInfo.zpw_ws);
    }
    async loginQR(options, callback) {
        if (!options)
            options = {};
        if (!options.userAgent)
            options.userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
        if (!options.language)
            options.language = "vi";
        const ctx = context.createContext(this.options.apiType, this.options.apiVersion);
        Object.assign(ctx.options, this.options);
        const loginQRResult = await loginQR.loginQR(ctx, options, callback);
        if (!loginQRResult)
            throw new ZaloApiError.ZaloApiError("Unable to login with QRCode");
        const imei = utils.generateZaloUUID(options.userAgent);
        if (callback) {
            // Thanks to @YanCastle for this great suggestion!
            callback({
                type: loginQR.LoginQRCallbackEventType.GotLoginInfo,
                data: {
                    cookie: loginQRResult.cookies,
                    imei,
                    userAgent: options.userAgent,
                },
                actions: null,
            });
        }
        return this.loginCookie(ctx, {
            cookie: loginQRResult.cookies,
            imei,
            userAgent: options.userAgent,
            language: options.language,
        });
    }
}

exports.API = apis.API;
exports.Zalo = Zalo;
