export async function onRequest(context) {
    const {
      request, // same as existing Worker API
      env, // same as existing Worker API
      params, // if filename includes [id] or [[path]]
      waitUntil, // same as ctx.waitUntil in existing Worker API
      next, // used for middleware or to fetch assets
      data, // arbitrary space for passing data between middlewares
    } = context;
    if (!env.PROXY_URL) {
        return new Response('Please set the PROXY_URL environment variable.', { status: 500 });
    }
    
    const replace_url = [];
    if (env.SEARCH_URL) {
        replace_url.push(env.PROXY_URL.trim());
        if (env.REPLACE_URL) {
            for (let u of env.REPLACE_URL.trim().split("\n")) {
                replace_url.push(u);
            }
        }
    }

    const target_url = new URL(env.PROXY_URL);
    const target_url_string = get_target_url_string(target_url);
    const headers = {};
    for (const [key, value] of request.headers) {
        headers[key] = value;
    }

    headers['host'] = target_url.host;
    headers['origin'] = target_url.origin;

    const referer = headers['referer'] || "";
    if (referer) {
        if (env.SEARCH_URL && referer.includes(env.SEARCH_URL)) {
            headers['referer'] = referer.replaceAll(env.SEARCH_URL, env.PROXY_URL);
        } else {
            headers['referer'] = env.PROXY_URL;
        }
    }

    const url = new URL(request.url);
    const target_url_full_url = `${target_url_string.slice(0,target_url_string.length - 1)}${url.pathname}${url.search}`;
    try {
        const response = await fetch(target_url_full_url, {
            method: request.method,
            headers,
            body: request.body,
            keepalive: false,
            redirect: "manual"
        });
        const contentType = response.headers.get("content-type") || "";
        if (replace_url.length > 0 && contentType.toLowerCase().includes("text/html")) {
            const originalHtml = await response.text();
            let replacedHtml = originalHtml;
            for (const rule of replace_url) {
                replacedHtml = replacedHtml.replaceAll(rule, env.SEARCH_URL);
            }
            const newHeaders = new Headers(response.headers);
            newHeaders.delete("content-length");
            newHeaders.delete("content-encoding");
            return new Response(replacedHtml, {
                status: response.status,
                statusText: response.statusText,
                headers: newHeaders,
            });
        }

        return response;
    } catch (error) {
        return new Response(`PROXY Target Error: ${error}`, { status: 500 });
    } 
}

function get_target_url_string(target_url) { 
    const target_url_array = [
        target_url.protocol,
        '//',
    ];

    if (target_url.username && target_url.password) {
        target_url_array.push(target_url.username);
        target_url_array.push(':');
        target_url_array.push(target_url.password);
        target_url_array.push('@');
    }

    target_url_array.push(target_url.host);
    if (target_url.port) {
        target_url_array.push(':');
        target_url_array.push(target_url.port);
    }

    target_url_array.push(target_url.pathname);

    const target_url_string = target_url_array.join('');

    return target_url_string;
}