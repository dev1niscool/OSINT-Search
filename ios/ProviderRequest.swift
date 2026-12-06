import Foundation

/// Each operation owns a session so redirects, cache state and authentication
/// from one provider can never affect another. Delegate callbacks run on main.
final class ProviderRequest: NSObject, URLSessionDataDelegate {
    static let endpoints = [
        "api.stackexchange.com": "/2.3/users",
        "itunes.apple.com": "/search",
        "api.gleif.org": "/api/v1/lei-records",
        "api.github.com": "/search/users",
        "www.wikidata.org": "/w/api.php",
        "api.crossref.org": "/works",
        "photon.komoot.io": "/api/",
        "services2.arcgis.com": "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query",
        "www.ebi.ac.uk": "/europepmc/webservices/rest/search",
        "geocoding.geo.census.gov": "/geocoder/locations/onelineaddress"
    ]
    static let limit = 1_048_576
    private var data = Data()
    private var httpStatus = 0
    private var done: ((Int, String) -> Void)?

    private static func exactDomainQuery(_ query: String?, _ prefix: String, _ suffix: String) -> Bool {
        guard let query = query, query.hasPrefix(prefix), query.hasSuffix(suffix) else { return false }
        let host = String(query.dropFirst(prefix.count).dropLast(suffix.count))
        return host.utf8.count <= 253 && host.range(of: #"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$"#, options: .regularExpression) != nil
    }

    static func make(_ raw: String, accept: String) -> URLRequest? {
        guard raw.utf8.count <= 8_192,
              !raw.contains("\\"), !raw.contains("#"),
              raw.utf8.allSatisfy({ $0 >= 33 && $0 <= 126 }),
              let parts = URLComponents(string: raw), parts.scheme == "https",
              let host = parts.host, parts.user == nil, parts.password == nil,
              raw.hasPrefix("https://" + host + "/"), parts.port == nil,
              let url = parts.url else { return nil }
        let path = parts.percentEncodedPath
        if host == "archive.org" {
            guard path == "/wayback/available", accept == "application/json",
                  exactDomainQuery(parts.percentEncodedQuery, "url=https%3A%2F%2F", "%2F") else { return nil }
        } else if host == "api.certspotter.com" {
            guard path == "/v1/issuances", accept == "application/json",
                  exactDomainQuery(parts.percentEncodedQuery, "domain=", "&expand=dns_names") else { return nil }
        } else if host == "api.gravatar.com" {
            guard parts.percentEncodedQuery == nil, accept == "application/json",
                  path.range(of: #"^/v3/profiles/[0-9a-f]{64}$"#, options: .regularExpression) != nil else { return nil }
        } else if host == "keys.openpgp.org" {
            let prefix = "/vks/v1/by-email/"
            guard path.hasPrefix(prefix), parts.percentEncodedQuery == nil else { return nil }
            let encoded = String(path.dropFirst(prefix.count))
            guard let address = encoded.removingPercentEncoding, !encoded.contains("/"),
                  !address.contains("/"), !address.contains("\\"), address.utf8.count <= 254,
                  address.utf8.allSatisfy({ $0 >= 33 && $0 <= 126 }),
                  address.components(separatedBy: "@").count == 2, !address.hasPrefix("@"), !address.hasSuffix("@"),
                  accept == "application/pgp-keys" else { return nil }
        } else {
            guard endpoints[host] == path, accept == "application/json" else { return nil }
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue(accept, forHTTPHeaderField: "Accept")
        request.setValue("SourceTrace/1.0 (public-record lookup)", forHTTPHeaderField: "User-Agent")
        return request
    }

    static func start(_ request: URLRequest, completion: @escaping (Int, String) -> Void) {
        let handler = ProviderRequest()
        handler.done = completion
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 18
        let session = URLSession(configuration: config, delegate: handler, delegateQueue: .main)
        session.dataTask(with: request).resume()
        session.finishTasksAndInvalidate()
    }

    private func finish(_ status: Int, _ text: String) {
        let callback = done
        done = nil
        callback?(status, text)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse else {
            finish(0, "Unexpected response from the source.")
            completionHandler(.cancel)
            return
        }
        httpStatus = http.statusCode
        guard (200..<300).contains(httpStatus) else {
            finish(httpStatus, "The source returned HTTP " + String(httpStatus) + ".")
            completionHandler(.cancel)
            return
        }
        guard response.expectedContentLength <= Int64(Self.limit) else {
            finish(0, "The source response exceeds 1 MiB.")
            completionHandler(.cancel)
            return
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
        guard done != nil else { return }
        guard chunk.count <= Self.limit - data.count else {
            finish(0, "The source response exceeds 1 MiB.")
            dataTask.cancel()
            return
        }
        data.append(chunk)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard error == nil, httpStatus != 0, let text = String(data: data, encoding: .utf8) else {
            finish(0, "The source could not be reached or returned unreadable data.")
            return
        }
        finish(httpStatus, text)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust {
            completionHandler(.performDefaultHandling, nil)
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }
}
