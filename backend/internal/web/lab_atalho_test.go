package web

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLabAtalhos(t *testing.T) {
	base, fora := t.TempDir(), t.TempDir()
	_ = os.MkdirAll(filepath.Join(base, "pasta", "sub"), 0o755)
	if err := labSemAtalho(base, "pasta/novo.txt"); err != nil {
		t.Fatal(err)
	}
	if err := labArvoreSemAtalho(base, "pasta"); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(fora, filepath.Join(base, "pasta", "sub", "saida")); err != nil {
		t.Fatal(err)
	}
	if labSemAtalho(base, "pasta/sub/saida/x.txt") == nil {
		t.Fatal("deveria recusar gravar através do atalho")
	}
	if labArvoreSemAtalho(base, "pasta") == nil {
		t.Fatal("deveria recusar compactar pasta com atalho")
	}
}
