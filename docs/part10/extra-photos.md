# 補講　写真を預かる：大きなファイルの道筋

第 24 章で `rails new` をしたとき、ファイルの保存を外しました。ここで足します。写真や動画を扱わないなら、飛ばして第 52 章へ進んでかまいません。

## この章のゴール

- 写真の受け取り方を 3 つ比べて、選べる
- 署名付き URL を渡しても安全な理由を、説明できる
- 届いたファイルを、名前ではなく中身で確かめられる
- 撮った場所を消し、縮めてから配れる

## iOS の視点

写真は、1 枚で数 MB あります。いつものリクエストの、数千倍です。電車の中では途中で切れますし、送り終わる前にアプリを閉じる人もいます。

`URLSession` には、アプリを閉じても送り続ける、バックグラウンドの仕組みがあります。条件は、**メモリーの中身ではなく、ファイルから送ること**です。これから作る形は、写真のファイルをそのまま 1 回 `PUT` するだけなので、この仕組みに乗せられます。

## 3 つの受け取り方

10 MB の写真を、3 通りで受け取って比べました。

| 受け取り方 | サーバーを通る量 | 増えるメモリー |
| --- | --- | --- |
| JSON に入れる。中身を文字に直す（Base64） | 13.3 MB | 35 MB |
| フォームで送る（multipart） | 10 MB | 18 MB |
| 許可だけ出し、置き場へ直接送ってもらう | 0.1 KB | ほぼ 0 |

1 つ目は、文字に直す分だけ、3 割大きくなります。2 つ目は、ブラウザのフォームの形で、第 5 部の CSV の取り込みもこれでした。小さなものなら、これで十分です。

写真や動画には、3 つ目を使います。10 人が同時に送ってきても、アプリのサーバーは忙しくなりません。

## 置き場

**オブジェクトストレージ**は、名前と中身だけを預かる、大きな棚です。S3 や Cloud Storage がこれにあたります。

アプリのサーバーのディスクには置けません。2 台に増やすと、片方にしかないからです（第 7 章）。コンテナなら、入れ替えるたびに消えます（第 49 章）。データベースに入れると、バックアップが重くなります。

棚は、公開しません。入れるときも、見せるときも、短いあいだだけ使える許可証を渡します。

## 許可証を渡す

![アプリは Rails から許可証をもらい、写真は置き場へ直接送る。Rails のワーカーが確かめ、作り直す](../images/part10-extra-1.png)

許可証は、**署名付き URL** です。Rails が作ったものをほどくと、こう書いてあります（見やすく縮めました）。

```text
{"key":"qf2ldnvj6ak8…","content_type":"image/jpeg","content_length":4311062,
 "checksum":"YyHKslDW6DqL0ccb3pYdEA=="}   05:30:34 まで
```

「この名前で、JPEG を、4,311,062 バイト、5 時 30 分まで」。隠してはいません。かわりに、サーバーだけが知る鍵で署名してあるので、1 文字でも変えると通りません。Cookie の印鑑（第 17 章）と同じです。

置き場は、誰が送ってきたかを知りません。許可証だけを見ます。**ログインと権限を確かめるのは、許可証を出すときです。**

- **期限は短く。** 拾った人が、あとから使えないように
- **種類と大きさも、署名に入れる。** 4 MB の写真の許可証で、1 GB の動画は置けない
- **名前は、こちらで決める。** 送られてきた名前を使うと、ほかの人のものを上書きされたり、`../` を混ぜられたりする

## Rails で作る

Rails の道具は **Active Storage** です。外してあったので、戻します。

```ruby
# config/application.rb（変わる所だけ）
require "active_storage/engine"  # 行の頭の # を外す

config.active_storage.draw_routes = false  # 用意された入口を、全部閉じる
```

```yaml
# config/storage.yml
local:
  service: Disk
  root: <%= Rails.root.join("storage") %>

test:
  service: Disk
  root: <%= Rails.root.join("tmp/storage") %>

amazon:
  service: S3
  region: ap-northeast-1
  bucket: <%= ENV["PHOTO_BUCKET"] %>
  access_key_id: <%= Rails.application.credentials.dig(:aws, :access_key_id) %>
  secret_access_key: <%= Rails.application.credentials.dig(:aws, :secret_access_key) %>
```

`config/environments/` の 3 つのファイルに、`config.active_storage.service = :local` のように書きます。テストは `:test`、本番は `:amazon` です。S3 とつなぐ `aws-sdk-s3` も、版を固定して `Gemfile` に足します（第 42 章）。

```bash
bin/rails active_storage:install  # 置き場の記録を持つ表
bin/rails generate model Photo task:references user:references upload:references
```

できたマイグレーションを、次のように直します。置き場の記録は、`active_storage_blobs` という表に入ります。

```ruby
# db/migrate/20261229060000_create_photos.rb
class CreatePhotos < ActiveRecord::Migration[8.1]
  def change
    create_table :photos do |t|
      t.references :task, null: false, foreign_key: true
      t.references :user, null: false, foreign_key: true
      # 届いたままのもの。作り直したら消す
      t.references :upload, foreign_key: { to_table: :active_storage_blobs }
      t.timestamps
    end
  end
end
```

用意された入口を閉じたのは、ログインを見ないものがあるからです。使うのは、手元のディスクを置き場の代わりにする、2 本だけです。

```ruby
# config/routes.rb（足す所だけ）
scope ActiveStorage.routes_prefix do
  put "disk/:encoded_token", to: "active_storage/disk#update", as: :update_rails_disk_service
  get "disk/:encoded_key/*filename", to: "active_storage/disk#show", as: :rails_disk_service
end

resources :photos, only: %i[show]  # 画面用

# api/v1 の中
resources :tasks, only: %i[show update destroy] do
  resources :photos, only: %i[create]
end
resources :photos, only: %i[show] do
  resource :arrival, only: %i[update]
end
```

テストを流すと、2 つ落ちます。「ログインせずに開けるページは、これだけ」（第 37 章）と、「全部の API が、説明書に載っている」（第 7 部の総合演習）です。どちらも、新しい入口を見つけてくれました。1 つ目は、署名を確かめる入口だと分かっているので、一覧に足します。2 つ目は、説明書を書き足します。

```ruby
# app/models/photo.rb
# タスクに付ける写真。upload は届いたままのもの、image は配ってよい形に作り直したもの
class Photo < ApplicationRecord
  TYPES = %w[image/jpeg image/png image/heic].freeze
  LIMIT = 20.megabytes

  belongs_to :task, touch: true
  belongs_to :user
  belongs_to :upload, class_name: "ActiveStorage::Blob", optional: true
  has_one_attached :image

  validate :upload_is_a_photo, on: :create

  after_destroy_commit -> { upload&.purge_later }

  scope :ready, -> { joins(:image_attachment) }
  scope :visible_to, ->(user) { where(task: user.visible_tasks) }
  scope :left_behind, -> { where.missing(:image_attachment).where(created_at: ...1.day.ago) }

  def ready? = image.attached?
  def arrived? = upload.present? && upload.service.exist?(upload.key)

  # 作り直したものに置き換え、届いたままのものを消す
  def replace_with(file)
    original = upload
    transaction do
      image.attach(io: file, filename: "photo.jpg", content_type: "image/jpeg")
      update!(upload: nil)
    end
    original.purge
  end

  private

  def upload_is_a_photo
    return if upload && TYPES.include?(upload.content_type) && upload.byte_size&.between?(1, LIMIT)

    errors.add(:upload, :invalid)
  end
end
```

`Task` と `User` には、`has_many :photos, dependent: :destroy` を足します。

```ruby
# app/controllers/api/v1/photos_controller.rb
class Api::V1::PhotosController < Api::V1::BaseController
  include ActiveStorage::SetCurrent

  # GET /api/v1/photos/:id
  def show
    photo = Photo.visible_to(Current.user).find(params[:id])
    render json: { id: photo.id, ready: photo.ready?, url: (photo.image.url(expires_in: 5.minutes) if photo.ready?) }
  end

  # POST /api/v1/tasks/:task_id/photos　写真はまだ受け取らない。置き場への許可証を渡す
  def create
    task = find_task(params[:task_id])
    authorize!(:edit_tasks, task.project)

    # 名前は、もらわない。置き場での名前は、Rails が毎回ちがうものを作る
    file = params.permit(:content_type, :byte_size, :checksum).merge(filename: "upload")
    upload = ActiveStorage::Blob.new(file)
    photo = task.photos.create!(user: Current.user, upload: upload)
    ticket = { url: upload.service_url_for_direct_upload(expires_in: 5.minutes),
               headers: upload.service_headers_for_direct_upload }
    render json: { id: photo.id, ready: false, upload: ticket }, status: :created
  end
end
```

「送り終わりました」は、言葉だけでは信じません。置き場を見て決めます。

```ruby
# app/controllers/api/v1/arrivals_controller.rb
# 「送り終わりました」を受け取る。言葉ではなく、置き場を見て決める
class Api::V1::ArrivalsController < Api::V1::BaseController
  # PUT /api/v1/photos/:photo_id/arrival　何度送っても、結果は同じ
  def update
    photo = Current.user.photos.visible_to(Current.user).find(params[:photo_id])
    return head :accepted if photo.ready?
    return problem(:conflict, "not-arrived", "まだ届いていません") unless photo.arrived?

    PreparePhotoJob.perform_later(photo)
    head :accepted
  end
end
```

## 届いたものを、信じない

署名で守れるのは、「言ったとおりの大きさと種類で送ってきた」ところまでです。`image/jpeg` と名乗る HTML かもしれません。

- **種類は、中身で見分ける。** 画像の先頭の数バイトは、種類ごとに決まっている
- **開くのは、別のプロセスで。** 画像を読むプログラムには、何度も穴が見つかっている。落ちても固まっても、ワーカーを巻き込まない
- **広さに上限を付ける。** 1.2 MB の PNG でも、縦横が 20,000 あると、開いたときに 1.2 GB になる
- **もとのまま配らない。** 写真には、撮った場所が入っていることがある。作り直したものだけを配る

縮める道具は libvips です。`brew install vips` で入ります。広さの上限（`VIPS_MAX_COORD`）は 8.16 からの機能で、古い版では黙って無視されます。`vips --version` で確かめてください。

```ruby
# app/models/photo_maker.rb
require "timeout"

# 届いたファイルから、配ってよい写真を作る。開くのは別のプロセスなので、落ちても固まっても、ワーカーは無事
class PhotoMaker
  class Refused < StandardError; end

  SECONDS = 30
  # よく試された読み手だけを使う。縦や横が 17,000 を超えるものは、開かない
  LIMITS = { "VIPS_BLOCK_UNTRUSTED" => "1", "VIPS_MAX_COORD" => "17000" }.freeze

  def initialize(file) = @file = file

  def call
    type = Marcel::MimeType.for(@file)  # 名前ではなく、中身で見分ける
    raise Refused, "写真ではない（#{type}）" unless Photo::TYPES.include?(type)

    Tempfile.create(["photo", ".jpg"], binmode: true) do |made|
      run "vipsthumbnail", @file.path, "--size", "2048x2048>", "--output-profile", "srgb",
          "--output", "#{made.path}[Q=82,keep=none]"
      yield made
    end
  end

  private

  def run(*command)
    pid = Process.spawn(LIMITS, *command, in: :close, out: File::NULL, err: File::NULL)
    _, status = Timeout.timeout(SECONDS) { Process.wait2(pid) }
    raise Refused, "開けない" unless status.success?
  rescue Timeout::Error
    Process.kill(:KILL, pid)
    Process.wait(pid)
    raise Refused, "時間がかかりすぎる"
  end
end
```

```ruby
# app/jobs/prepare_photo_job.rb
# 届いた写真を確かめ、作り直す。写真でなければ、行ごと消す
class PreparePhotoJob < ApplicationJob
  # 2 つのワーカーが同時に始め、先に終わったほうが、もとの写真を消した
  discard_on ActiveStorage::FileNotFoundError

  def perform(photo)
    return if photo.upload.nil?  # 2 回目。もう終わっている

    photo.upload.open { |file| PhotoMaker.new(file).call { |made| photo.replace_with(made) } }
  rescue PhotoMaker::Refused, ActiveStorage::IntegrityError => error
    logger.info("写真を断った: #{error.message}")
    photo.destroy!
  end
end
```

4.3 MB の写真を通すと、0.3 秒で 0.76 MB になりました。横向きに寝ていた写真は起き、撮った場所は消えています。縦横 20,000 の PNG は、0.03 秒で断られました。

Active Storage にも、縮めた写真を作る `variant` があります。使わなかったのは、もとの写真を残さないためと、開く所を別のプロセスに分けるためです。

本番のイメージには、第 49 章の `Dockerfile` の「動かすのに要るもの」に、`libvips-tools` と、HEIC を読む `libheif-plugin-libde265` を足します。

## 見せる

画面から見るときも、見てよい人かを確かめてから、短いあいだだけ使える URL へ送ります。

```ruby
# app/controllers/photos_controller.rb
# 見てよい人かを確かめてから、5 分だけ使える URL へ送る
class PhotosController < ApplicationController
  include ActiveStorage::SetCurrent

  def show
    photo = Photo.visible_to(Current.user).ready.find(params[:id])
    redirect_to photo.image.url(expires_in: 5.minutes), allow_other_host: true
  end
end
```

```erb
<% @task.photos.ready.order(:id).each.with_index(1) do |photo, number| %>
  <%= image_tag photo_path(photo), alt: "#{@task.title} の写真 #{number}", loading: "lazy", width: 320 %>
<% end %>
```

置き場が別のドメインなら、CSP の `img_src`（第 41 章）に、そのドメインを足します。ブラウザから直接送るなら、置き場の側に CORS の許しも要ります（第 33 章）。

## 片付ける

許可証だけもらって、送ってこない人がいます。`CleanUpJob`（演習 45-5）の `perform` の終わりに足します。

```ruby
# 許可証をもらったまま、送られてこなかったもの。どこにも付いていないファイル
Photo.left_behind.find_each(&:destroy!)
ActiveStorage::Blob.unattached.where(created_at: ...2.days.ago).find_each(&:purge_later)
```

## テスト

`test/fixtures/files/photo.jpg` に、撮った場所の入った JPEG を 1 枚置いて動かします。

```ruby
# test/integration/api/v1/photos_test.rb
require "test_helper"

class Api::V1::PhotosTest < ApiTestCase
  include ActiveJob::TestHelper

  setup do
    @task = tasks(:milk)
    @bytes = file_fixture("photo.jpg").binread  # 撮った場所が入っている写真
  end

  test "許可証をもらい、置き場へ送り、作り直した写真を受け取る" do
    id, upload = ticket.values_at("id", "upload")
    assert_equal 204, send_to_storage(upload, @bytes)

    perform_enqueued_jobs { put "/api/v1/photos/#{id}/arrival" }
    assert_response :accepted
    get "/api/v1/photos/#{id}"
    assert_schema "Photo"
    assert_equal true, json["ready"]

    get json["url"]
    assert_equal "image/jpeg", response.media_type
    assert_includes @bytes, "Exif"
    assert_not_includes response.body, "Exif"
    assert_equal 1, ActiveStorage::Blob.count, "届いたままの写真が残っている"
  end

  test "許可証と違うものは、置き場が断る" do
    upload = ticket["upload"]
    assert_equal 422, send_to_storage(upload, @bytes + "x")
    assert_equal 422, send_to_storage(upload, @bytes, "Content-Type" => "text/html")
    assert_equal 422, send_to_storage(upload, @bytes.reverse)
    assert_equal 404, send_to_storage(upload.merge("url" => "#{upload["url"]}x"), @bytes)

    travel 6.minutes
    assert_equal 404, send_to_storage(upload, @bytes)
  end

  test "写真でないもの、大きすぎるもの、おかしな数には、許可証を出さない" do
    assert_no_difference -> { ActiveStorage::Blob.count } do
      [{ content_type: "text/html" }, { content_type: nil }, { byte_size: 21.megabytes }, { byte_size: 0 },
       { byte_size: "99999999999999999999" }, { byte_size: "たくさん" }].each do |change|
        ticket(**change)
        assert_response :unprocessable_content, change.inspect
      end
    end
  end

  test "届いていないのに、届いたと言われても、信じない" do
    put "/api/v1/photos/#{ticket["id"]}/arrival"
    assert_response :conflict
    assert_no_enqueued_jobs
  end

  test "何度知らせても、作り直すのは 1 回" do
    id, upload = ticket.values_at("id", "upload")
    send_to_storage(upload, @bytes)
    2.times { put "/api/v1/photos/#{id}/arrival" }
    assert_enqueued_jobs 2, only: PreparePhotoJob

    perform_enqueued_jobs
    assert_equal [true, 1], [Photo.find(id).ready?, ActiveStorage::Blob.count]
  end

  test "名札だけ JPEG の、別のものは、消す" do
    page = "<html><script>alert(1)</script></html>"
    id, upload = ticket(page).values_at("id", "upload")
    assert_equal 204, send_to_storage(upload, page)
    perform_enqueued_jobs { put "/api/v1/photos/#{id}/arrival" }

    get "/api/v1/photos/#{id}"
    assert_response :not_found
    assert_equal 0, ActiveStorage::Blob.count
  end

  test "見るだけの人は送れない。入っていない人には、写真があることも教えない" do
    id = ticket["id"]
    @token = users(:suzuki).sessions.issue_token
    ticket
    assert_response :forbidden
    put "/api/v1/photos/#{id}/arrival"
    assert_response :not_found

    @token = users(:tanaka).sessions.issue_token
    get "/api/v1/photos/#{id}"
    assert_response :not_found
  end

  test "送られてこなかったものは、1 日たったら片付ける" do
    ticket
    travel 25.hours
    perform_enqueued_jobs { CleanUpJob.perform_now }
    assert_equal [0, 0], [Photo.count, ActiveStorage::Blob.count]
  end

  private

  def ticket(bytes = @bytes, **changes)
    file = { content_type: "image/jpeg", byte_size: bytes.bytesize, checksum: OpenSSL::Digest::MD5.base64digest(bytes) }
    post "/api/v1/tasks/#{@task.id}/photos", params: file.merge(changes), as: :json
    json
  end

  # 置き場は、誰が送ってきたかを見ない。許可証だけを見る
  def send_to_storage(upload, bytes, headers = {})
    process(:put, upload["url"], params: bytes, headers: upload["headers"].merge(headers))
  end
end
```

## アプリから送る

```swift
struct Ticket: Decodable {
    struct Upload: Decodable { let url: URL; let headers: [String: String] }
    let id: Int
    let upload: Upload
}

/// 許可証のとおりに、置き場へ直接送る。トークンは付けない
func send(_ file: URL, with ticket: Ticket) async throws {
    var request = URLRequest(url: ticket.upload.url)
    request.httpMethod = "PUT"
    request.allHTTPHeaderFields = ticket.upload.headers
    let (_, response) = try await URLSession.shared.upload(for: request, fromFile: file)
    guard let http = response as? HTTPURLResponse, 200..<300 ~= http.statusCode else {
        throw URLError(.badServerResponse)
    }
}
```

許可証をもらうときに送る `checksum` は、中身の MD5 です。CryptoKit の `Insecure.MD5` で作ります。途中で壊れていないかを見るだけで、守りには使っていません。

アプリを閉じても送り続けるなら、`URLSessionConfiguration.background` と `uploadTask(with:fromFile:)` に替えます。いつ送り始めるかを iOS が決めるので、許可証の期限は長めにします。S3 が期限を見るのは、リクエストが届いた瞬間だけです。

## まとめ

- 大きなものは、アプリのサーバーを通さない。許可証を渡し、置き場へ直接送ってもらう
- 許可証には、名前、種類、大きさ、期限を書いて、まとめて署名する
- 届いたものは、中身で見分け、別のプロセスで開き、作り直してから配る
- 見せるときも、権限を確かめてから、短いあいだだけ使える URL を渡す
- 送られてこなかったものを、毎日片付ける

## 演習課題

### 補-1 ★ 受け取り方を選ぶ

3 つの受け取り方のどれを使い、何に気をつけますか。

1. 端末で 200 KB に縮めた、プロフィールの絵
2. 30 分の動画
3. 経費のレシート。Web の画面から、写真と PDF を 10 枚まとめて送る
4. コメントへの「いいね」の絵文字

### 補-2 ★ 足りない守りを数える

直すためのコードです。足りない所が、少なくとも 6 つあります。

```ruby
def create
  name = params[:filename]
  File.binwrite("public/uploads/#{name}", Base64.decode64(params[:data]))
  Photo.create(task_id: params[:task_id], path: name)
  render json: { url: "/uploads/#{name}" }
end
```

### 補-3 ★★ 許可証を作る

署名付き URL を作る `UploadTicket` を書いてください。渡す側の `issue` と、置き場の側の `verify` です。

```ruby
# photo/upload_ticket_test.rb
require "minitest/autorun"
require_relative "upload_ticket"

class UploadTicketTest < Minitest::Test
  NOW = Time.utc(2026, 12, 29, 10)
  OFFICE = UploadTicket.new(secret: "k" * 32, base: "https://storage.example.com")

  def setup = @url = OFFICE.issue("photos/abc.jpg", type: "image/jpeg", size: 4_000, now: NOW)

  def test_決めたとおりに送れば_置く場所が返る
    assert_equal "photos/abc.jpg", check(@url)
    assert_equal "photos/abc.jpg", check(@url, now: NOW + 299)
  end

  def test_5_分たったら_使えない
    assert_nil check(@url, now: NOW + 301)
  end

  def test_送り方が_1_つでも違えば_断る
    assert_nil check(@url, method: "GET")
    assert_nil check(@url, type: "text/html")
    assert_nil check(@url, size: 4_001)
  end

  def test_URL_を書き換えたら_断る
    assert_nil check(@url.sub("abc.jpg", "xyz.jpg"))
    assert_nil check(@url.sub(/expires=\d+/, "expires=#{(NOW + 86_400).to_i}"), now: NOW + 600)
    assert_nil check(@url.sub(/signature=\h+/, "signature="))
    assert_nil check("https://storage.example.com/photos/abc.jpg")
  end

  def test_ほかの鍵で作ったものは_断る
    other = UploadTicket.new(secret: "x" * 32, base: "https://storage.example.com")
    assert_nil check(other.issue("photos/abc.jpg", type: "image/jpeg", size: 4_000, now: NOW))
  end

  # 項目をただつなげて署名すると、"a/1" と "2" の組が、"a/" と "12" の組と同じになる
  def test_つなぎ目をずらしても_通らない
    url = OFFICE.issue("photos/1", type: "2image/png", size: 10, now: NOW)
    assert_nil check(url.sub("photos/1", "photos/12"), type: "image/png", size: 10)
  end

  private

  def check(url, method: "PUT", type: "image/jpeg", size: 4_000, now: NOW)
    OFFICE.verify(method, url, type: type, size: size, now: now)
  end
end
```

### 補-4 ★★ 先頭だけで見分ける

先頭の数十バイトから、画像の種類と大きさを読む `ImageProbe` を書いてください。全部を開かなくても、広すぎる画像を断れるようになります。

```ruby
# photo/image_probe_test.rb
require "minitest/autorun"
require_relative "image_probe"

class ImageProbeTest < Minitest::Test
  PNG = "89504E470D0A1A0A0000000D4948445200000FC000000BD00802000000".freeze
  GIF = "4749463839614001F000".freeze
  # 先頭の印、Exif（中に、160 × 120 の見本の写真が入っている）、大きさ
  JPEG = %w[FFD8 FFE10014 457869660000 FFC0001108007800A003 0000 FFC20011 080BD00FC003].join

  def test_種類と大きさが分かる
    assert_equal ["image/png", 4032, 3024], probe(PNG).deconstruct
    assert_equal ["image/gif", 320, 240], probe(GIF).deconstruct
  end

  def test_JPEG_は_区切りをたどる
    assert_equal ["image/jpeg", 4032, 3024], probe(JPEG).deconstruct
  end

  def test_名前が_jpg_でも_中身を見る
    assert_nil ImageProbe.call("<html><script>alert(1)</script></html>")
    assert_nil ImageProbe.call("")
  end

  def test_大きさの所まで届いていなければ_nil
    { PNG => 24, GIF => 10, JPEG => 33 }.each do |hex, needed|
      bytes = [hex].pack("H*")
      needed.times { |size| assert_nil ImageProbe.call(bytes.byteslice(0, size)), "#{size} バイト" }
      refute_nil ImageProbe.call(bytes.byteslice(0, needed))
    end
  end

  private

  def probe(hex) = ImageProbe.call([hex].pack("H*"))
end
```

JPEG は、「`FF`、種類、長さ（2 バイト。自分の 2 バイトを含む）、中身」の区切りが並んでいます。大きさは、種類が `C0`〜`CF`（`C4`、`C8`、`CC` を除く）の区切りに、「精度 1 バイト、縦 2 バイト、横 2 バイト」の順で入っています。

**使い方のまとめ**

大きさが書いてある場所は、次のとおりです。位置は、0 から数えます。

| 種類 | 先頭の印 | 大きさ |
| --- | --- | --- |
| PNG | `\x89PNG\r\n\x1A\n`、長さ（4）、`IHDR` | 位置 16 から、幅（4）、高さ（4）。大きい位から並ぶ |
| GIF | `GIF87a` か `GIF89a` | 位置 6 から、幅（2）、高さ（2）。**小さい位から**並ぶ |
| JPEG | `\xFF\xD8` | 区切りをたどった先 |

- `"\x00\x01\x00\x02".unpack("@2 n")` → `[2]`：`@2` は「位置 2 から」。`n` と `N` は、大きい位から並ぶ 2 バイトと 4 バイト
- `"\x01\x00".unpack1("v")` → `1`：`v` と `V` は、小さい位から並ぶ 2 バイトと 4 バイト
- `"\xFF\xD8".b.match?(/\A\xFF\xD8/n)` → `true`：`/…/n` は、文字ではなくバイトで比べる
- `"あいう".byteslice(0, 3)` → `"あ"`：バイトで数えて切り出す

### 補-5 ★★★ 画質を変えずに、場所だけ消す

作り直すと、少しずつ画質が落ちます。JPEG の画像の部分には触れず、撮った場所だけを取り除く `JpegCleaner` を書いてください。

```ruby
# photo/jpeg_cleaner_test.rb
require "minitest/autorun"
require_relative "jpeg_cleaner"

class JpegCleanerTest < Minitest::Test
  SECRET = "35.6812N 139.7671E".freeze  # 消えてほしい、撮った場所
  TABLES = [[0xDB, "tables"], [0xC0, "size"], [0xC4, "codes"]].freeze
  # FF 00 と FF D0 は、画像の一部。区切りではない
  SCAN = "\x11\xFF\x00\x22\xFF\xD0\x33".b

  def test_場所と_ひとことを_消す
    photo = jpeg([0xE1, exif(1)], [0xE1, "http://ns.adobe.com/xap/1.0/\0#{SECRET}"], [0xED, SECRET], [0xFE, SECRET])
    assert_equal jpeg, JpegCleaner.call(photo)
  end

  def test_向きは_残す
    [exif(6), exif(6, little: true)].each do |data|
      cleaned = JpegCleaner.call(jpeg([0xE1, data]))
      refute_includes cleaned, SECRET
      assert_equal jpeg([0xE1, "Exif\0\0MM\0*".b + [8, 1, 0x112, 3, 1, 6, 0, 0].pack("Nn3Nn2N")]), cleaned
    end
  end

  def test_色を決めるものは_残す
    photo = jpeg([0xE0, "JFIF\0..."], [0xE2, "ICC_PROFILE\0..."], [0xEE, "Adobe..."])
    assert_equal photo, JpegCleaner.call(photo)
  end

  # iPhone の写真には、うしろに別の写真が続くものがある。そちらにも、場所が入っている
  def test_終わりの印より_うしろは_捨てる
    photo = jpeg([0xE2, "MPF\0..."]) + jpeg([0xE1, exif(1)])
    assert_equal jpeg, JpegCleaner.call(photo)
  end

  def test_何回かに分けて送る_JPEG
    twice = "\xFF\xD8".b + part(0xDA, "a") + SCAN + part(0xC4, "codes") + part(0xDA, "b") + SCAN + "\xFF\xD9".b
    assert_equal twice, JpegCleaner.call(twice)
  end

  def test_壊れたものは_断る
    whole = jpeg([0xE1, exif(6)])
    ["", "GIF89a", *(0...whole.bytesize).map { |size| whole.byteslice(0, size) }].each do |bytes|
      assert_raises(JpegCleaner::Broken, bytes.inspect) { JpegCleaner.call(bytes) }
    end
    # 向きが書いてあるはずの場所が、でたらめ
    lost = "Exif\0\0MM\0*\xFF\xFF\xFF\xFF".b
    assert_equal jpeg, JpegCleaner.call(jpeg([0xE1, lost]))
  end

  private

  def part(kind, data) = [0xFF, kind, data.bytesize + 2].pack("CCn") + data.b

  def jpeg(*extra)
    parts = [*extra, *TABLES, [0xDA, "start"]].map { |kind, data| part(kind, data) }
    ["\xFF\xD8".b, *parts, SCAN, "\xFF\xD9".b].join
  end

  # 機種、向き、場所の順に 3 項目
  def exif(turn, little: false)
    short, long = little ? %w[v V] : %w[n N]
    entries = [[0x110, 2, 4, 0x41424300], [0x112, 3, 1, little ? turn : turn << 16], [0x8825, 4, 1, 50]]
    "Exif\0\0".b + (little ? "II*\0" : "MM\0*").b + [8, 3].pack(long + short) +
      entries.map { |entry| entry.pack("#{short}2#{long}2") }.join + [0].pack(long) + SECRET
  end
end
```

合格したら、自分の iPhone で撮った写真（JPEG）を通し、Mac の「プレビュー」の「インスペクタ」で、前と後を比べます。

**使い方のまとめ**

残すか捨てるかは、区切りの種類で決めます。

| 種類 | 中身 | すること |
| --- | --- | --- |
| `E1` | Exif と、編集の記録。場所や機種が入る | 向きだけを残す |
| `E0`、`E2`、`EE` | `JFIF`、色の決まり（`ICC_PROFILE`）、`Adobe` | 中身がこの 3 つなら残す |
| ほかの `E0`〜`EF`、`FE` | アプリが足したものと、ひとこと | 捨てる |
| `DA` | このあとに、画像の本体が続く | 残す。本体も、そのまま写す |
| `D9` | 終わりの印 | ここまでで終わる |

Exif の中は、次の順に並んでいます。

- `Exif\0\0`（6 バイト）のあとに、並べ方の印（`MM` は大きい位から、`II` は小さい位から）、数の 42（2 バイト）、表の位置（4 バイト。`MM` や `II` の先頭から数える）
- 表は、項目の数（2 バイト）と、12 バイトの項目の並び。1 つの項目は、番号（2）、型（2）、個数（4）、値（4）。向きの番号は `0x112`

使う道具です。

- `bytes.index(/\xFF[^\x00\xD0-\xD7]/n, 100)`：位置 100 から後ろで、はじめに合う位置
- `"abcdef".scan(/.{2}/mn)` → `["ab", "cd", "ef"]`：決まった長さずつに分ける。`m` は改行も 1 文字とみなす印、`n` はバイトで数える印

---

[前へ：第51章 監視と障害対応](ch51-monitoring.md) ｜ [目次](../README.md) ｜ [次へ：第52章 卒業制作](ch52-graduation.md)
