use std::path::Path;

use crate::{HttpHeader, HttpRequest};

pub(crate) fn read_and_parse_request(path: &Path) -> Result<HttpRequest, String> {
    let content = std::fs::read_to_string(path).map_err(|err| err.to_string())?;
    Ok(parse_http_request(&content))
}

pub(crate) fn save_request_file(path: &Path, request: &HttpRequest) -> Result<(), String> {
    let content = format_http_request(request);
    std::fs::write(path, content).map_err(|err| err.to_string())
}

pub(crate) fn format_http_request(request: &HttpRequest) -> String {
    let method = request.method.trim().to_ascii_uppercase();
    let method = if method.is_empty() { "GET" } else { &method };
    let url = request.url.trim();

    let mut out = if url.is_empty() {
        method.to_string()
    } else {
        format!("{method} {url}")
    };

    for header in &request.headers {
        let key = header.key.trim();
        if key.is_empty() {
            continue;
        }
        out.push('\n');
        out.push_str(key);
        out.push_str(": ");
        out.push_str(header.value.trim());
    }

    if !request.body.is_empty() {
        out.push_str("\n\n");
        out.push_str(&request.body.replace("\r\n", "\n"));
    }

    out.push('\n');
    out
}

pub(crate) fn parse_http_request(content: &str) -> HttpRequest {
    let normalized = content.replace("\r\n", "\n");
    let mut lines = normalized.lines();

    let mut method = "GET".to_string();
    let mut url = String::new();

    // 1. Find the first request line (skip blank lines and comments).
    for line in lines.by_ref() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let (Some(first), Some(second)) = (parts.next(), parts.next()) {
            method = first.to_ascii_uppercase();
            url = second.to_string();
        } else {
            url = trimmed.to_string();
        }
        break;
    }

    // 2. Parse headers until the first blank line or `###` separator.
    let mut headers = Vec::new();
    for line in lines.by_ref() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if trimmed.starts_with("###") {
            return HttpRequest {
                method,
                url,
                headers,
                body: String::new(),
            };
        }
        if trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            headers.push(HttpHeader {
                key: k.trim().to_string(),
                value: v.trim().to_string(),
            });
        }
    }

    // 3. Collect remaining lines as body until EOF or `###`.
    let body_lines: Vec<&str> = lines
        .take_while(|line| !line.trim_start().starts_with("###"))
        .collect();
    let body = body_lines.join("\n").trim_end_matches('\n').to_string();

    HttpRequest {
        method,
        url,
        headers,
        body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_post_request_with_headers_and_body() {
        let raw = "\
# Create user
POST https://api.example.com/users HTTP/1.1
Content-Type: application/json
Authorization: Bearer token123

{
  \"name\": \"alice\"
}
";
        let req = parse_http_request(raw);
        assert_eq!(req.method, "POST");
        assert_eq!(req.url, "https://api.example.com/users");
        assert_eq!(req.headers.len(), 2);
        assert_eq!(req.headers[0].key, "Content-Type");
        assert_eq!(req.headers[0].value, "application/json");
        assert_eq!(req.headers[1].key, "Authorization");
        assert_eq!(req.headers[1].value, "Bearer token123");
        assert_eq!(req.body, "{\n  \"name\": \"alice\"\n}");
    }

    #[test]
    fn defaults_method_to_get_when_omitted() {
        let req = parse_http_request("https://api.example.com/ping\n");
        assert_eq!(req.method, "GET");
        assert_eq!(req.url, "https://api.example.com/ping");
        assert!(req.headers.is_empty());
        assert!(req.body.is_empty());
    }

    #[test]
    fn formats_and_roundtrips_http_request() {
        let req = HttpRequest {
            method: "post".to_string(),
            url: "https://api.example.com/items".to_string(),
            headers: vec![
                HttpHeader {
                    key: "Content-Type".to_string(),
                    value: "application/json".to_string(),
                },
                HttpHeader {
                    key: "   ".to_string(),
                    value: "ignored".to_string(),
                },
            ],
            body: "{\"ok\":true}".to_string(),
        };
        let formatted = format_http_request(&req);
        assert_eq!(
            formatted,
            "POST https://api.example.com/items\nContent-Type: application/json\n\n{\"ok\":true}\n"
        );
        let parsed = parse_http_request(&formatted);
        assert_eq!(parsed.method, "POST");
        assert_eq!(parsed.url, "https://api.example.com/items");
        assert_eq!(parsed.headers.len(), 1);
        assert_eq!(parsed.headers[0].key, "Content-Type");
        assert_eq!(parsed.headers[0].value, "application/json");
        assert_eq!(parsed.body, "{\"ok\":true}");
    }
}
