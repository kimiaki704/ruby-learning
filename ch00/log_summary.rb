log_file_result = File.readlines('ch00/access.log')
# 添削（直す）メンバー名の method は、全オブジェクトが持つ Object#method を上書きします。
# 添削　　　　log.method(:path) が ArgumentError になり、空のログでは nil.method の
# 添削　　　　「引数の数が違う」というエラー文が出て、原因が見えません。verb にしましょう。
# 添削（よい）Data.define の選び方は適切です。教科書の Struct は entry.ms = 0 で書き換えられますが、
# 添削　　　　Data は NoMethodError になります。読み込んだ記録を変えられない形で、続けてください。
Log = Data.define(:at, :method, :path, :status_code, :response_time)

log_array = log_file_result.map {|line|
  at, method, path, status_code, response_time = line.split
  Log.new(at, method, path, status_code, response_time)
}

# 添削（直す）問題の出力は「件数: 6」です。「ログの件数: 6」だと、1 行目が問題文と合いません。
puts "ログの件数: #{log_array.size}"

log_status_tally = log_array.map(&:status_code).tally
# 添削（直す）tally は、出てきた順に並べます。500、404、200 の順のログだと、その順で出力されます。
# 添削　　　　log_status_tally.sort.each にすると、問題の出力のように、ステータスの小さい順になります。
log_status_tally.each do |status, count|
  puts "#{status}: #{count}"
end

# 添削（直す）to_i は、「abc」も、列が足りない行の nil も、黙って 0 にします。処理時間が abc だけの
# 添削　　　　ログで「最も遅い: GET /a abcms」と出ました。0-2 で選んだ Integer() を、Log.new に渡す前に
# 添削　　　　使えば、壊れた行で ArgumentError になります。数値にしたあとは max_by で足ります。
max_response_time = log_array.map(&:response_time).map(&:to_i).max
max_response_time_log = log_array.find {|log| log.response_time.to_i == max_response_time }

puts "最も遅い: #{max_response_time_log.method} #{max_response_time_log.path} #{max_response_time_log.response_time}ms"

__END__

==== 添削 0-3 ====
判定：あと少し（出力の 1 行目が問題文と違う。並び順と、壊れた値の扱いも直す）
あなたのほうがよい所：Data.define で、読み込んだ記録を書き換えられない形にした。教科書の Struct は書き換えられる。
教科書のほうがよい所：出力が問題文と同じ。ステータスを sort で並べる。Integer() で読むので、壊れた行に気づける。
　　　　　　　　　　　File.readlines("#{__dir__}/access.log") なので、ch00/ の中から動かしても読める（あなたのコードは ENOENT になる）。
次にすること：「ログの件数」の puts を「件数」に直し、ruby ch00/log_summary.rb の出力を、問題文の出力と並べて確かめる。

---- 模範解答 ----
教科書の解答の Struct を、あなたが選んだ Data.define に替えたものです。メンバー名は method ではなく verb にしています。
問題文の入力と、ほかの 9 通りの入力（空のファイル、壊れた値、列が足りない行、余分な列、末尾の空行、とても大きい値など）で、
教科書の解答と同じ出力になることを確かめました。

Entry = Data.define(:time, :verb, :path, :status, :ms)

entries = File.readlines("#{__dir__}/access.log", chomp: true).map do |line|
  time, verb, path, status, ms = line.split(" ")
  Entry.new(time, verb, path, Integer(status), Integer(ms))
end

puts "件数: #{entries.size}"

entries.map(&:status).tally.sort.each do |status, count|
  puts "#{status}: #{count}"
end

slowest = entries.max_by(&:ms)
puts "最も遅い: #{slowest.verb} #{slowest.path} #{slowest.ms}ms"
