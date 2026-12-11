package handlers

import "testing"

func TestExtractOrderIDFromContent(t *testing.T) {
	tests := []struct {
		name     string
		code     string
		content  string
		wantID   int64
		wantCode string
		wantOK   bool
	}{
		{"exact code field", "DDC42", "", 42, "DDC42", true},
		{"lowercase in bank content", "", "MBVCB CHUYEN TIEN ddc108 CAM ON", 108, "DDC108", true},
		{"no spaces around code", "", "FT26345DDC7X", 7, "DDC7", true},
		{"no match", "", "CHUYEN TIEN MUA HOA", 0, "", false},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			id, code, ok := ExtractOrderIDFromContent(tc.code, tc.content)
			if ok != tc.wantOK || id != tc.wantID || code != tc.wantCode {
				t.Fatalf("got (%d, %q, %v), want (%d, %q, %v)", id, code, ok, tc.wantID, tc.wantCode, tc.wantOK)
			}
		})
	}
}

func TestExtractSePayAPIKey(t *testing.T) {
	cases := map[string]string{
		"Apikey my-secret-key": "my-secret-key",
		"apikey my-secret-key": "my-secret-key",
		"Bearer my-secret-key": "my-secret-key",
		"my-secret-key":        "my-secret-key",
		"":                     "",
	}
	for input, want := range cases {
		if got := extractSePayAPIKey(input); got != want {
			t.Fatalf("extractSePayAPIKey(%q) = %q, want %q", input, got, want)
		}
	}
}
