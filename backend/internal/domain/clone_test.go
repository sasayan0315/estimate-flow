package domain

import (
	"reflect"
	"testing"
	"time"
)

// fill はすべてのポインタとスライスに値を入れる。nil のままだと、共有していても気づけないため。
func fill(v reflect.Value) {
	if v.Type() == reflect.TypeFor[time.Time]() {
		return
	}
	switch v.Kind() {
	case reflect.Pointer:
		v.Set(reflect.New(v.Type().Elem()))
		fill(v.Elem())
	case reflect.Slice:
		v.Set(reflect.MakeSlice(v.Type(), 2, 2))
		for i := range v.Len() {
			fill(v.Index(i))
		}
	case reflect.Struct:
		for i := range v.NumField() {
			fill(v.Field(i))
		}
	}
}

// checkNotShared は a と b が同じメモリを指していないかを、項目をたどって調べる。
func checkNotShared(t *testing.T, path string, a, b reflect.Value) {
	if a.Type() == reflect.TypeFor[time.Time]() {
		return
	}
	switch a.Kind() {
	case reflect.Pointer, reflect.Slice:
		if a.Pointer() == b.Pointer() {
			t.Errorf("%s を複製元と共有している", path)
			return
		}
		if a.Kind() == reflect.Pointer {
			checkNotShared(t, path, a.Elem(), b.Elem())
			return
		}
		for i := range a.Len() {
			checkNotShared(t, path+"[]", a.Index(i), b.Index(i))
		}
	case reflect.Struct:
		for i := range a.NumField() {
			checkNotShared(t, path+"."+a.Type().Field(i).Name, a.Field(i), b.Field(i))
		}
	case reflect.Map, reflect.Chan, reflect.Func, reflect.Interface:
		t.Errorf("%s は %s 型。Clone とこの検査の両方に対応を足す", path, a.Kind())
	}
}

// 項目を足したときの Clone の書き忘れを、型をたどって見つける。
func TestCloneSharesNothing(t *testing.T) {
	var e Estimate
	fill(reflect.ValueOf(&e).Elem())
	c := e.Clone()
	if !reflect.DeepEqual(e, c) {
		t.Fatal("複製で値が変わっている")
	}
	checkNotShared(t, "Estimate", reflect.ValueOf(e), reflect.ValueOf(c))
}
