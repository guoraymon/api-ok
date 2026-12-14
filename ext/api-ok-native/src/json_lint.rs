use crate::JsonError;

/// Replaces `{{...}}` placeholders outside JSON string literals with equal-char-length
/// numeric placeholders (`0` followed by spaces) so `serde_json` validates JSON syntax
/// without shifting line or column numbers.
fn mask_template_vars(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let len = chars.len();
    let mut i = 0;
    let mut in_string = false;
    let mut escaped = false;

    while i < len {
        let ch = chars[i];
        if in_string {
            out.push(ch);
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            i += 1;
            continue;
        }

        if ch == '"' {
            in_string = true;
            out.push(ch);
            i += 1;
            continue;
        }

        if ch == '{' && i + 1 < len && chars[i + 1] == '{' {
            // Find closing `}}` on the same line.
            let mut j = i + 2;
            let mut found = None;
            while j + 1 < len {
                if chars[j] == '\n' || chars[j] == '\r' {
                    break;
                }
                if chars[j] == '}' && chars[j + 1] == '}' {
                    found = Some(j + 2);
                    break;
                }
                j += 1;
            }

            if let Some(end) = found {
                let span_len = end - i;
                out.push('0');
                for _ in 1..span_len {
                    out.push(' ');
                }
                i = end;
                continue;
            }
        }

        out.push(ch);
        i += 1;
    }

    out
}

/// Validates JSON text, returning the first syntax error with 1-based line and column,
/// or `None` when empty/whitespace-only or valid JSON.
pub fn validate_json(content: &str) -> Option<JsonError> {
    if content.trim().is_empty() {
        return None;
    }

    let masked = mask_template_vars(content);
    match serde_json::from_str::<serde_json::Value>(&masked) {
        Ok(_) => None,
        Err(err) => Some(JsonError {
            line: err.line() as u32,
            column: err.column() as u32,
            message: err.to_string(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_and_whitespace_are_valid() {
        assert!(validate_json("").is_none());
        assert!(validate_json("   \n\t  ").is_none());
    }

    #[test]
    fn valid_json_returns_none() {
        assert!(validate_json(r#"{"name": "api-ok", "count": 3, "ok": true}"#).is_none());
    }

    #[test]
    fn template_vars_inside_and_outside_strings_are_allowed() {
        let input = "{\n  \"id\": {{userId}},\n  \"auth\": \"Bearer {{token}}\"\n}";
        assert!(validate_json(input).is_none());
    }

    #[test]
    fn syntax_error_reports_accurate_line_and_column() {
        let input = "{\n  \"a\": 1,\n}";
        let err = validate_json(input).expect("expected trailing comma error");
        assert_eq!(err.line, 3);
        assert_eq!(err.column, 1);
        assert!(err.message.contains("trailing comma"));
    }

    #[test]
    fn error_after_template_var_keeps_exact_column() {
        // Line 1: {"id": {{userId}}, "bad": }
        // Column of `}` at the end is 27 (1-based)
        let input = r#"{"id": {{userId}}, "bad": }"#;
        let err = validate_json(input).expect("expected syntax error");
        assert_eq!(err.line, 1);
        assert_eq!(err.column, 27);
    }
}
