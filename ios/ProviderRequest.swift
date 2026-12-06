import Foundation
import Darwin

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
    private static let publishedLists: Set<String> = [
        "https://cinsscore.com/list/ci-badguys.txt",
        "https://www.spamhaus.org/drop/drop_v4.json",
        "https://www.spamhaus.org/drop/drop_v6.json",
        "https://lists.blocklist.de/lists/all.txt",
        "https://blocklist.greensnow.co/greensnow.txt",
        "https://rules.emergingthreats.net/blockrules/compromised-ips.txt",
        "https://check.torproject.org/torbulkexitlist",
    ]
    private static let rdapPrefixes = [
        "rdap.arin.net": "/registry/",
        "rdap.db.ripe.net": "/",
        "rdap.apnic.net": "/",
        "rdap.lacnic.net": "/rdap/",
        "rdap.afrinic.net": "/rdap/",
    ]
    private static let identifierPaths = [
        "archive.org": #"\A/metadata/(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/metadata\z"#,
        "api.datacite.org": #"\A/dois/10\.[0-9]{4,9}/(?![a-z0-9._-]*\.\.)[a-z0-9][a-z0-9._-]{0,120}\z"#,
        "registry.npmjs.org": #"\A/(?:[a-z0-9][a-z0-9._-]{0,213}|(?=.{1,216}/latest$)@[a-z0-9][a-z0-9._-]*%2F[a-z0-9][a-z0-9._-]*)/latest\z"#,
        "pypi.org": #"\A/pypi/(?=[a-z0-9-]{1,214}/json$)[a-z0-9]+(?:-[a-z0-9]+)*/json\z"#,
        "rubygems.org": #"\A/api/v1/(?:gems/[A-Za-z0-9][A-Za-z0-9._-]{0,99}|profiles/(?![0-9]{1,40}[.])[A-Za-z0-9][A-Za-z0-9_-]{0,39})\.json\z"#,
        "api.github.com": #"\A/users/(?![A-Za-z0-9-]*--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\z"#,
        "codeberg.org": #"\A/api/v1/users/(?![sS][eE][aA][rR][cC][hH]$)(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,37}[A-Za-z0-9_])?\z"#,
        "mastodon.social": #"\A/api/v1/accounts/lookup\?acct=[A-Za-z0-9][A-Za-z0-9_]{0,29}\z"#,
        "hacker-news.firebaseio.com": #"\A/v0/user/[A-Za-z0-9][A-Za-z0-9_-]{0,14}\.json\z"#,
        "dev.to": #"\A/api/users/by_username\?url=[A-Za-z0-9][A-Za-z0-9_]{0,29}\z"#,
    ]
    private static let recordPaths = [
        "keybase.io": #"^/_/api/1\.0/user/lookup\.json\?username=(?![a-z0-9_]*__)[a-z0-9][a-z0-9_]{0,14}[a-z0-9]&fields=basics%2Cpublic_keys$"#,
        "gitlab.com": #"^/api/v4/groups/[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?/projects\?visibility=public&with_shared=false&include_subgroups=false&simple=true&per_page=5&page=1$"#,
        "hashlookup.circl.lu": #"^/lookup/sha256/[a-f0-9]{64}$"#,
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

    private static func validRegistryRecord(_ record: String) -> Bool {
        if record.hasPrefix("autnum/") {
            let text = String(record.dropFirst(7))
            guard let asn = UInt32(text), asn > 0, asn != 23456, !(64496...65551).contains(asn), asn < 4200000000 else { return false }
            return String(asn) == text
        }
        guard record.hasPrefix("ip/") else { return false }
        let text = String(record.dropFirst(3))
        if text.contains(":") {
            var addr = in6_addr()
            return text.range(of: #"^[23][a-f0-9]{3}[a-f0-9:]{2,35}$"#, options: .regularExpression) != nil &&
                !text.hasPrefix("2001:db8:") && !text.hasPrefix("3fff:") && !text.hasPrefix("2002:") &&
                inet_pton(AF_INET6, text, &addr) == 1
        }
        var addr = in_addr()
        guard inet_pton(AF_INET, text, &addr) == 1 else { return false }
        let bytes = text.components(separatedBy: ".").compactMap { Int($0) }
        guard bytes.count == 4 else { return false }
        let a = bytes[0], b = bytes[1], c = bytes[2]
        return a > 0 && a < 224 && a != 10 && a != 127 &&
            !(a == 100 && (64...127).contains(b)) && !(a == 169 && b == 254) &&
            !(a == 172 && (16...31).contains(b)) && !(a == 192 && b == 168) &&
            !(a == 192 && b == 0 && (c == 0 || c == 2)) &&
            !(a == 198 && (b == 18 || b == 19 || b == 51 && c == 100)) &&
            !(a == 203 && b == 0 && c == 113)
    }

    private static func validTitle(_ query: String?, _ prefix: String, _ suffix: String, _ kind: String) -> Bool {
        guard let query = query, query.hasPrefix(prefix), query.hasSuffix(suffix),
              query.count > prefix.count + suffix.count else { return false }
        let encoded = query.dropFirst(prefix.count).dropLast(suffix.count)
        guard !encoded.contains("&"),
              let value = encoded.replacingOccurrences(of: "+", with: " ").removingPercentEncoding,
              !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              value.utf16.count <= (kind == "notice" ? 200 : kind == "title" ? 180 : 160) else { return false }
        if kind == "notice" {
            return value.uppercased() == value && value.range(of: #"\A(?:''|[\p{L}\p{N}\p{M} .,’&()/#“”!\x22+-])+\z"#, options: .regularExpression) != nil
        }
        if kind == "company" { return value.range(of: #"[\p{Cc}\p{Cf}]"#, options: .regularExpression) == nil }
        return kind == "author" ? value.range(of: #"^[\p{L}\p{M}\p{N} .,'’&()-]+$"#, options: .regularExpression) != nil :
            value.range(of: #"[\p{Cc}\p{Cf}|#<>\[\]{}]"#, options: .regularExpression) == nil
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
        let target = path + (parts.percentEncodedQuery.map { "?" + $0 } ?? "")
        if publishedLists.contains(raw) {
            guard accept == "text/plain" else { return nil }
        } else if let prefix = rdapPrefixes[host] {
            guard accept == "application/rdap+json", parts.percentEncodedQuery == nil, path.hasPrefix(prefix),
                  validRegistryRecord(String(path.dropFirst(prefix.count))) else { return nil }
        } else if let pattern = identifierPaths[host], raw == "https://" + host + target,
                  target.range(of: pattern, options: .regularExpression) != nil {
            guard accept == "application/json" else { return nil }
        } else if let pattern = recordPaths[host] {
            guard accept == "application/json", target.range(of: pattern, options: .regularExpression) != nil else { return nil }
        } else if host == "api.gleif.org", accept == "application/json", parts.percentEncodedQuery == nil,
                  path.range(of: #"^/api/v1/lei-records/[A-Z0-9]{18}[0-9]{2}$"#, options: .regularExpression) != nil {
            // A single LEI record has no filter parameters.
        } else if host == "en.wikipedia.org" {
            guard accept == "application/json", path == "/w/api.php",
                  validTitle(parts.percentEncodedQuery, "action=query&format=json&formatversion=2&prop=pageprops&ppprop=disambiguation&redirects=1&titles=", "", "title") else { return nil }
        } else if host == "openlibrary.org" {
            guard accept == "application/json", path == "/search/authors.json",
                  validTitle(parts.percentEncodedQuery, "q=", "&limit=5", "author") else { return nil }
        } else if host == "data.delaware.gov" {
            guard accept == "application/json", path == "/resource/dir6-wx8v.json",
                  validTitle(parts.percentEncodedQuery, "company_name=", "&%24select=company_name%2Cdate_of_notice%2Cdate_of_breach%2Csample_of_notice&%24order=date_of_notice+DESC&%24limit=10", "company") else { return nil }
        } else if host == "data.wa.gov" {
            guard accept == "application/json", path == "/resource/sb4j-ca4h.json",
                  validTitle(parts.percentEncodedQuery, "%24select=id%2Cname%2Cdatesubmitted%2Cwashingtoniansaffected&%24where=upper%28trim%28name%29%29+%3D+%27", "%27&%24order=datesubmitted+DESC&%24limit=8", "notice") else { return nil }
        } else if host == "haveibeenpwned.com" {
            guard accept == "application/json", path == "/api/v3/breaches",
                  exactDomainQuery(parts.percentEncodedQuery, "domain=", "") else { return nil }
        } else if host == "crt.sh" {
            guard accept == "application/json", path == "/",
                  exactDomainQuery(parts.percentEncodedQuery, "q=", "&match=%3D&output=json&exclude=expired") else { return nil }
        } else if host == "index.commoncrawl.org" {
            guard accept == "application/json", path == "/CC-MAIN-2026-47-index",
                  exactDomainQuery(parts.percentEncodedQuery, "url=", "%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1") else { return nil }
        } else if host == "archive.org" {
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
        request.setValue("SourceTrace/1.4 (+https://github.com/dev1niscool/OSINT-Search)", forHTTPHeaderField: "User-Agent")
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
