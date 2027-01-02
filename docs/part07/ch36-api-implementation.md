# 第 36 章　API の実装とスキーマ：約束を、コードと説明書にする

## この章のゴール

- 画面と同じモデルを使い、API のコントローラを分けて書ける
- 返す項目を選び、見せてはいけないものを漏らさない
- どんな失敗も、同じ形の JSON で返せる
- OpenAPI で説明書を書き、実物とのずれをテストで見つけられる
- Swift から呼び出し、失敗まで扱える

## iOS の視点

`Codable` の構造体には、受け取る形が書いてあります。届いた JSON をそのまま画面に渡さず、いちど自分の型に直しました。サーバーでも同じことをします。モデルをそのまま外へ出さず、**外に見せる形**を別に書きます。

この章の API は、まだ誰でも使えます。手元だけで動かし、公開しないでください。ログインは第 37 章、「見てよい人か」の判断は第 39 章で足します。

## 画面とは別の入口

```ruby
# config/routes.rb に足す
namespace :api, defaults: { format: :json } do
  namespace :v1 do
    resources :projects, only: %i[index show] do
      resources :tasks, only: %i[index create]
    end
    resources :tasks, only: %i[show update destroy] do
      resource :completion, only: %i[update destroy]
    end
  end
end
```

```ruby
# app/controllers/api/v1/base_controller.rb
class Api::V1::BaseController < ActionController::API
  include ProblemDetails
end
```

`ActionController::API` は、いつもの `ActionController::Base` から、画面のためのもの（ビュー、お知らせ、CSRF の検査など）を除いた土台です。

画面のコントローラに `respond_to` で JSON を足すこともできます。けれども、画面はいつでも変えられ、API は古いアプリに縛られます。変わる速さが違うものは、分けておくほうが楽です。モデルは共用なので、決まりを 2 回書くことにはなりません。

API だけのアプリを作るなら、`rails new 名前 --api` が使えます。

## 返すものを選ぶ

いちばん短い書き方は `render json: @task` です。使わないでください。**全部のカラム**が外へ出ます。いまは困らなくても、`users` に `password_digest` を足した日に、それも一緒に出ていきます。

出すものを、1 つずつ書きます。

```ruby
# app/serializers/api/v1/task_serializer.rb
class Api::V1::TaskSerializer
  def initialize(task) = @task = task

  def as_json(*)
    {
      id: @task.id,
      project_id: @task.project_id,
      title: @task.title,
      notes: @task.notes,
      status: @task.status,
      due_on: @task.due_on,
      completed_at: @task.completed_at&.utc&.iso8601,
      assignee: @task.assignee && { id: @task.assignee.id, name: @task.assignee.name },
      labels: @task.labels.map(&:name).sort,
      comments_count: @task.comments_count
    }
  end
end
```

`app` の下に新しいフォルダを作ったら、サーバーを起動し直してください。`render json:` は、渡したものの `as_json` を呼び、その結果を JSON にします。Jbuilder や Alba のような gem もありますが、まずは素の Ruby で十分です。

```ruby
# app/controllers/api/v1/tasks_controller.rb
class Api::V1::TasksController < Api::V1::BaseController
  before_action :set_task, only: %i[show update destroy]

  # GET /api/v1/projects/:project_id/tasks?status=todo&limit=20&cursor=…
  def index
    tasks = project.tasks.with_status(params[:status]).includes(:assignee, :labels)
    page = TaskPage.new(tasks, **params.permit(:limit, :cursor).to_h.symbolize_keys)
    render json: { tasks: page.tasks.map { |task| serialize(task) }, next_cursor: page.next_cursor }
  end

  def show
    render json: serialize(@task)
  end

  # POST /api/v1/projects/:project_id/tasks
  def create
    task = project.tasks.create!(task_params)
    render json: serialize(task), status: :created, location: api_v1_task_url(task)
  end

  # PATCH /api/v1/tasks/:id　送られてきた項目だけを変える
  def update
    @task.update!(task_params)
    render json: serialize(@task)
  end

  def destroy
    @task.destroy!
    head :no_content
  end

  private

  def project = Project.find(params[:project_id])

  def set_task
    @task = Task.find(params[:id])
  end

  def task_params
    params.permit(:title, :notes, :due_on, :status, :assignee_id, labels: []).tap do |attributes|
      attributes[:label_names] = attributes.delete(:labels) if attributes.key?(:labels)
    end
  end

  def serialize(task) = Api::V1::TaskSerializer.new(task)
end
```

- 失敗の分かれ道がありません。`find` と `create!` が例外を投げ、あとで見る共通の場所が受け止めます
- `project.tasks` から探しているので、N+1 を防ぐ `includes` も、絞り込みも、画面と同じものを使えます
- `assignee` と `labels` は、`TaskSerializer` が読みます。`includes` を忘れると、件数の分だけ SQL が増えます

```ruby
# app/controllers/api/v1/completions_controller.rb
class Api::V1::CompletionsController < Api::V1::BaseController
  before_action :set_task

  # PUT /api/v1/tasks/:task_id/completion　何度送っても、結果は同じ
  def update
    @task.done! unless @task.done?
    render json: Api::V1::TaskSerializer.new(@task)
  end

  # DELETE /api/v1/tasks/:task_id/completion
  def destroy
    @task.todo! if @task.done?
    render json: Api::V1::TaskSerializer.new(@task)
  end

  private

  def set_task
    @task = Task.find(params[:task_id])
  end
end
```

2 回目の `PUT` では何もしません。完了した時刻が、あとの時刻に書き換わらないようにするためです。

プロジェクトのほうは、同じ形で自分で書いてみてください。`ProjectsController` の `index` と `show`、そして `id`、`name`、`archived`、`progress`（`done` と `total`）を返す `ProjectSerializer` です。解答のページに例があります。

## 続きを渡す

前の章で決めたカーソルを作ります。締め切りのないタスクもあるので、`NULL` を「無限に先の日」に置き換えて比べます。

```ruby
# app/models/task_page.rb
# 締め切りの近い順に、前回の続きから取り出す。締め切りのないものは最後
class TaskPage
  class InvalidCursor < StandardError; end

  DEFAULT_LIMIT = 20
  MAX_LIMIT = 100
  DUE = "coalesce(tasks.due_on, 'infinity')"

  def initialize(tasks, limit: nil, cursor: nil)
    @tasks = tasks
    @limit = (limit.presence || DEFAULT_LIMIT).to_i.clamp(1, MAX_LIMIT)
    @after = decode(cursor) if cursor.present?
  end

  def tasks = rows.first(@limit)
  def next_cursor = (encode(tasks.last) if rows.size > @limit)

  private

  # 1 件だけ多く読んで、続きがあるかを知る
  def rows
    @rows ||= begin
      scope = @tasks.order(Arel.sql(DUE), :id).limit(@limit + 1)
      scope = scope.where("(#{DUE}, tasks.id) > (?::date, ?)", *@after) if @after
      scope.to_a
    end
  end

  def encode(task)
    Base64.urlsafe_encode64("#{task.due_on || 'infinity'}/#{task.id}", padding: false)
  end

  def decode(cursor)
    due, id = Base64.urlsafe_decode64(cursor).split("/")
    [due == "infinity" ? due : Date.iso8601(due), Integer(id, 10)]
  rescue ArgumentError, TypeError
    raise InvalidCursor
  end
end
```

`order` に式を書くときの `Arel.sql` は、「この文字列は自分で書いた SQL で、利用者の入力は混ざっていない」という宣言です。利用者から届いた値は、`?` で渡しています。

```text
$ curl "http://localhost:3000/api/v1/projects/1/tasks?limit=1"
{"tasks":[{"id":3,"project_id":1,"title":"電気代を払う","notes":"","status":"todo",
"due_on":"2026-12-26","completed_at":null,"assignee":null,"labels":[],
"comments_count":1}],"next_cursor":"MjAyNi0xMi0yNi8z"}
```

## 画面では起きなかった入力

画面では、担当者は一覧から選び、日付はカレンダーから選びました。API には、何でも届きます。試すと、3 つとも困ったことになります。

| 送ったもの | 起きたこと |
| --- | --- |
| `"assignee_id": 999999` | 500。いない人を指して、外部キーに断られた |
| `"notes": null` | 500。`NOT NULL` に断られた |
| `"due_on": "あした"` | **201 で成功**。締め切りは空になった |

いちばん困るのは 3 つ目です。エラーにならず、入力が消えます。画面の選択肢は、守りにはなりません。決まりはモデルに書きます。

```ruby
# app/models/task.rb に足す
normalizes :notes, with: ->(notes) { notes.to_s }, apply_to_nil: true

validate :due_on_is_a_date
validate :assignee_exists, if: :assignee_id

private

# 日付として読めない文字は、黙って nil になる。気づかずに消してしまうのを防ぐ
def due_on_is_a_date
  errors.add(:due_on, :invalid) if due_on.nil? && due_on_before_type_cast.present?
end

def assignee_exists
  errors.add(:assignee_id, :invalid) if assignee.nil?
end
```

ラベルは、画面では「買い物, 急ぎ」という 1 つの文字列でした。API では配列で受け取るので、どちらでも入れられるようにします。

```ruby
# app/models/concerns/labelable.rb（一部）
# 入れただけでは、まだ何も作らない。検証に通ってから、保存のときに作る
def label_names=(names)
  names = names.split(/[,、]/) if names.is_a?(String)
  @label_names = Array(names).map(&:squish).compact_blank.uniq
end
```

テストを流すと、CSV の取り込みで「締め切りは不正な値です」が 2 回出るようになります。取り込みにも同じ検査を書いていたからです。モデルに移したので、そちらは消します。

```ruby
# app/models/task_csv_import.rb（一部）
def build(row, members)
  Task.new(project: @project, title: row["タイトル"], due_on: row["締め切り"], assignee: members[row["担当"]]).tap do |task|
    task.validate
    # いない人は、黙って空にせずに知らせる
    task.errors.add(:assignee, "「#{row["担当"]}」はメンバーにいません") if row["担当"].present? && task.assignee.nil?
  end
end
```

## 失敗をそろえる

`rescue_from` は、コントローラで起きた例外を 1 か所で受け止めます。

```ruby
# app/controllers/concerns/problem_details.rb
# エラーの形を、1 か所でそろえる（RFC 9457）
module ProblemDetails
  extend ActiveSupport::Concern

  included do
    rescue_from ActiveRecord::RecordNotFound do
      problem :not_found, "not-found", "見つかりません"
    end

    rescue_from ActiveRecord::RecordInvalid do |error|
      problem :unprocessable_content, "invalid", "入力を確認してください", errors: invalid_fields(error.record)
    end

    rescue_from ActionController::BadRequest, TaskPage::InvalidCursor do
      problem :bad_request, "bad-request", "送られてきた内容を読み取れません"
    end
  end

  private

  def problem(status, name, title, **extra)
    body = { type: "/problems/#{name}", title: title, status: Rack::Utils.status_code(status), **extra }
    render json: body, status: status, content_type: "application/problem+json"
  end

  def invalid_fields(record)
    record.errors.map do |error|
      { field: error.attribute, code: error.type, message: error.full_message }
    end
  end
end
```

`error.type` は、`:blank` や `:invalid` のような検証の種類です。文を直しても変わらないので、アプリの分岐に使えます。

### コントローラに届かない失敗

知らない URL、壊れた JSON、想定外の例外は、ここまで届きません。そのままだと HTML のエラーページが返り、アプリはデコードに失敗します。

最後の受け皿を、`exceptions_app` で差し替えます。中身は、第 15 章で作った Rack アプリです。

```ruby
# lib/problem_exceptions.rb
# コントローラに届かなかった失敗も、API には同じ形で返す
class ProblemExceptions
  def self.call(env)
    request = ActionDispatch::Request.new(env)
    unless request.original_fullpath.start_with?("/api/")
      return ActionDispatch::PublicExceptions.new(Rails.public_path).call(env)
    end

    status = request.path_info.delete_prefix("/").to_i  # "/404" の形で届く
    body = { type: "about:blank", title: Rack::Utils::HTTP_STATUS_CODES[status], status: status }
    [status, { "content-type" => "application/problem+json" }, [body.to_json]]
  end
end
```

```ruby
# config/application.rb
config.exceptions_app = ->(env) { ProblemExceptions.call(env) }

# config/environments/development.rb　開発中の詳しいエラーも、JSON で返す
config.debug_exception_response_format = :api
```

開発中は、詳しいエラーの表示が先に働きます。`exceptions_app` が使われるのは、本番だけです。

## テスト

```ruby
# test/integration/api/v1/tasks_test.rb
require "test_helper"

class Api::V1::TasksTest < ActionDispatch::IntegrationTest
  include OpenapiAssertions

  test "続きから読むと、全部を 1 回ずつ、締め切りの近い順に受け取れる" do
    titles = []
    cursor = nil
    loop do
      get api_v1_project_tasks_url(projects(:home), limit: 1, cursor: cursor)
      assert_response :success
      assert_schema "TaskList"
      titles += json["tasks"].pluck("title")
      break unless (cursor = json["next_cursor"])
    end
    assert_equal ["電気代を払う", "牛乳を買う"], titles
  end

  test "作ると 201 と、その場所が返る" do
    post api_v1_project_tasks_url(projects(:home)), as: :json,
      params: { title: " 卵を　買う ", due_on: "2026-12-31", labels: %w[買い物 急ぎ], assignee_id: users(:sato).id }
    assert_response :created
    assert_schema "Task"
    assert_equal api_v1_task_url(json["id"]), response.location
    assert_equal ["卵を 買う", "2026-12-31", "佐藤", %w[急ぎ 買い物]],
      [json["title"], json["due_on"], json.dig("assignee", "name"), json["labels"]]
  end

  test "だめな入力は 422。どの欄が、なぜだめかが返る" do
    post api_v1_project_tasks_url(projects(:home)), as: :json,
      params: { title: "", due_on: "あした", status: "finished", assignee_id: 0 }
    assert_response :unprocessable_content
    assert_schema "Problem"
    assert_equal({ "title" => "blank", "due_on" => "invalid", "status" => "inclusion", "assignee_id" => "invalid" },
      json["errors"].to_h { |error| error.values_at("field", "code") })
  end

  test "PATCH は、送った項目だけを変える。null は、消すという意味" do
    patch api_v1_task_url(tasks(:milk)), params: { due_on: nil }, as: :json
    assert_response :success
    assert_equal [nil, "牛乳を買う", ["買い物"]], json.values_at("due_on", "title", "labels")
  end

  test "完了は、2 回送っても結果が変わらない" do
    2.times { put api_v1_task_completion_url(tasks(:milk)) }
    assert_response :success
    first = json["completed_at"]
    travel 1.hour
    put api_v1_task_completion_url(tasks(:milk))
    assert_equal first, json["completed_at"]
  end

  test "ないものは 404、読めないカーソルは 400" do
    get api_v1_task_url(0)
    assert_response :not_found
    assert_schema "Problem"

    get api_v1_project_tasks_url(projects(:home), cursor: "xyz")
    assert_response :bad_request
  end

  test "消すと 204。本文はない" do
    delete api_v1_task_url(tasks(:milk))
    assert_response :no_content
    assert_empty response.body
  end

  private

  def json = response.parsed_body
end
```

`as: :json` を付けると、JSON で送ります。`response.parsed_body` は、返ってきた JSON を読んだものです。`assert_schema` は、これから作ります。

## 説明書を書く

API の説明書には、**OpenAPI** という世界共通の書き方があります。人が読めるだけでなく、機械も読めます。

```yaml
openapi: 3.1.0
info:
  title: タスク管理 API
  version: 1.0.0
paths:
  /api/v1/projects/{project_id}/tasks:
    get:
      operationId: listTasks
      summary: 締め切りの近い順に、タスクを返す
      parameters:
        - $ref: "#/components/parameters/ProjectId"
        - { name: status, in: query, schema: { $ref: "#/components/schemas/Status" } }
        - { name: limit, in: query, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
        - { name: cursor, in: query, description: 前の応答の next_cursor, schema: { type: string } }
      responses:
        "200":
          description: タスクの一覧
          content: { application/json: { schema: { $ref: "#/components/schemas/TaskList" } } }
        default: { $ref: "#/components/responses/Problem" }
    post:
      operationId: createTask
      summary: タスクを作る
      parameters:
        - $ref: "#/components/parameters/ProjectId"
      requestBody:
        required: true
        content: { application/json: { schema: { $ref: "#/components/schemas/TaskInput" } } }
      responses:
        "201":
          description: 作ったタスク
          content: { application/json: { schema: { $ref: "#/components/schemas/Task" } } }
        default: { $ref: "#/components/responses/Problem" }
components:
  parameters:
    ProjectId: { name: project_id, in: path, required: true, schema: { type: integer } }
  responses:
    Problem:
      description: 失敗
      content: { application/problem+json: { schema: { $ref: "#/components/schemas/Problem" } } }
  schemas:
    Status: { type: string, enum: [todo, doing, done] }
    Task:
      type: object
      additionalProperties: false
      required: [id, project_id, title, notes, status, due_on, completed_at, assignee, labels, comments_count]
      properties:
        id: { type: integer }
        project_id: { type: integer }
        title: { type: string }
        notes: { type: string }
        status: { $ref: "#/components/schemas/Status" }
        due_on: { type: [string, "null"], format: date }
        completed_at: { type: [string, "null"], format: date-time }
        assignee:
          oneOf:
            - $ref: "#/components/schemas/Person"
            - type: "null"
        labels: { type: array, items: { type: string } }
        comments_count: { type: integer }
    TaskList:
      type: object
      additionalProperties: false
      required: [tasks, next_cursor]
      properties:
        tasks: { type: array, items: { $ref: "#/components/schemas/Task" } }
        next_cursor: { type: [string, "null"], description: 続きがなければ null }
    TaskInput:
      type: object
      properties:
        title: { type: string, maxLength: 100 }
        notes: { type: string, maxLength: 5000 }
        status: { $ref: "#/components/schemas/Status" }
        due_on: { type: [string, "null"], format: date }
        assignee_id: { type: [integer, "null"] }
        labels: { type: array, items: { type: string, maxLength: 20 } }
    Person:
      type: object
      additionalProperties: false
      required: [id, name]
      properties:
        id: { type: integer }
        name: { type: string }
    Problem:
      type: object
      required: [type, title, status]
      properties:
        type: { type: string }
        title: { type: string }
        status: { type: integer }
        errors:
          type: array
          items:
            type: object
            required: [field, code, message]
            properties:
              field: { type: string }
              code: { type: string }
              message: { type: string }
```

- `$ref` で、同じ形を使い回します
- `type: [string, "null"]` は、「文字列か `null`」です
- `required` は、「必ず項目がある」という意味です。`null` でもかまいません
- `additionalProperties: false` は、「ここに書いていない項目は返さない」という約束です。漏れを見つけるために付けています

説明書がいちばん困るのは、**古くなったとき**です。コードを直して説明書を忘れると、うそを書いた紙が残ります。そこで、テストで照らし合わせます。`Gemfile` の `group :test` に `gem "json_schemer", "2.5.0"` を足してください。

```ruby
# test/support/openapi_assertions.rb
# 返ってきた JSON が、docs/openapi.yaml の説明どおりかを確かめる
module OpenapiAssertions
  DOCUMENT = JSONSchemer.openapi(YAML.load_file(Rails.root.join("docs/openapi.yaml")))

  def assert_schema(name)
    errors = DOCUMENT.schema(name).validate(JSON.parse(response.body)).map { |error| error["error"] }
    assert_empty errors, "docs/openapi.yaml の #{name} と違います"
  end
end
```

`test_helper.rb` で `require_relative "support/openapi_assertions"` とすれば使えます。シリアライザーに項目を足して説明書を忘れると、テストが落ちます。

説明書からは、読みやすいページ（Redoc、Swagger UI）、Swift のコード（Swift OpenAPI Generator）、Dart のコード（OpenAPI Generator）も作れます。チームで進めるなら、先に説明書を書いて見てもらい、サーバーとアプリを同時に作り始めるのがおすすめです。

## アプリから呼ぶ

自動で作る前に、いちど手で書いて、約束がどう役立つかを見ます。

```swift
import Foundation

struct TaskItem: Decodable, Identifiable {
    enum Status: String, Decodable { case todo, doing, done }
    struct Person: Decodable { let id: Int; let name: String }

    let id: Int
    let title: String
    let status: Status
    let dueOn: String?      // "2026-12-31"。時刻がないので Date にしない
    let completedAt: Date?
    let assignee: Person?
    let labels: [String]
}

struct TaskList: Decodable {
    let tasks: [TaskItem]
    let nextCursor: String?
}

struct Problem: Decodable, Error {
    struct Field: Decodable { let field: String; let code: String; let message: String }

    let type: String
    let title: String
    let status: Int
    var errors: [Field]?
}

struct TasksAPI {
    let baseURL: URL

    func tasks(projectID: Int, cursor: String? = nil) async throws -> TaskList {
        var url = baseURL.appending(path: "projects/\(projectID)/tasks")
        if let cursor { url.append(queryItems: [URLQueryItem(name: "cursor", value: cursor)]) }
        return try await send(URLRequest(url: url))
    }

    func createTask(projectID: Int, title: String) async throws -> TaskItem {
        var request = URLRequest(url: baseURL.appending(path: "projects/\(projectID)/tasks"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["title": title])
        return try await send(request)
    }

    private func send<Response: Decodable>(_ request: URLRequest) async throws -> Response {
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        guard 200..<300 ~= status else {
            // 途中の機械が HTML を返すこともある。そのときも、同じ型で扱えるようにする
            throw (try? decoder.decode(Problem.self, from: data))
                ?? Problem(type: "about:blank", title: "通信に失敗しました", status: status)
        }
        return try decoder.decode(Response.self, from: data)
    }
}
```

- 型の名前は `TaskItem` にしました。`Task` だと、Swift Concurrency の `Task` とぶつかります
- エラーの形がそろっているので、`catch let problem as Problem` の 1 か所で、欄ごとの文まで出せます
- 一覧を包んでおいたので、`nextCursor` を一緒に受け取れます

シミュレータからは `http://localhost:3000` でつながります。`http` での通信は既定で止められるので、開発用の設定だけで `NSAllowsLocalNetworking` を許可してください。

## まとめ

- 画面と API は、コントローラを分け、モデルを共用する
- 返す項目は 1 つずつ書く。モデルをそのまま返さない
- 画面で選べない値も届く。決まりはモデルに書く
- 失敗は `rescue_from` と `exceptions_app` で、全部同じ形にする
- 説明書は OpenAPI で書き、テストで実物と照らし合わせる

## 演習課題

### 36-1 ★ 困るところを見つける

次のコードの問題を、5 つ以上見つけてください。

```ruby
class Api::V1::UsersController < ApplicationController
  skip_forgery_protection

  def index
    render json: User.all
  end

  def show
    render json: User.find(params[:id]).as_json(include: :comments)
  rescue => error
    render json: { error: error.message }
  end
end
```

### 36-2 ★ `curl` で一周する

タスクを作り、題名を変え、完了にし、消すまでを `curl` で行ってください。その前に、それぞれの状態コードを予想します。次も試して、返ってくる `type` と `errors` を見てください。

1. 題名を空にして作る
2. 消したタスクを、もう一度消す
3. `-d '{"title":'` のように、途中で切れた JSON を送る

### 36-3 ★★ コメントの API

説明書に `Comment` と `CommentList` を足し、次のテストに合格させてください。ログインができるまでは、書いた人を `author_id` で受け取ります。

```ruby
# test/integration/api/v1/comments_test.rb
require "test_helper"

class Api::V1::CommentsTest < ActionDispatch::IntegrationTest
  include OpenapiAssertions

  test "コメントを、書いた順に返す" do
    tasks(:bill).comments.create!(author: users(:sato), body: "払いました")
    get api_v1_task_comments_url(tasks(:bill))
    assert_response :success
    assert_schema "CommentList"
    assert_equal [%w[山田 今週中にお願いします], %w[佐藤 払いました]],
      json["comments"].map { |comment| [comment.dig("author", "name"), comment["body"]] }
  end

  test "書き込むと 201 で、作ったコメントが返る" do
    post api_v1_task_comments_url(tasks(:milk)), params: { author_id: users(:sato).id, body: "2 本お願い" }, as: :json
    assert_response :created
    assert_schema "Comment"
    assert_equal 1, tasks(:milk).reload.comments_count
  end

  test "本文が空なら 422、タスクがなければ 404" do
    post api_v1_task_comments_url(tasks(:milk)), params: { author_id: users(:sato).id, body: " " }, as: :json
    assert_response :unprocessable_content
    assert_equal [%w[body blank]], json["errors"].map { |error| error.values_at("field", "code") }

    get api_v1_task_comments_url(0)
    assert_response :not_found
  end

  test "コメントが増えても、問い合わせは 3 回のまま" do
    3.times { |i| tasks(:bill).comments.create!(author: users(%i[sato yamada][i % 2]), body: "#{i} 回目") }
    assert_queries_count(3) { get api_v1_task_comments_url(tasks(:bill)) }
  end

  private

  def json = response.parsed_body
end
```

### 36-4 ★★ 無限スクロール

一覧の続きを読む `TaskFeed` を、Swift で書いてください（Dart でもかまいません）。画面からは、最後の行が見えるたびに `loadMore()` が呼ばれます。

アプリは作らず、`ruby-learning` の `ch36/task_feed.swift` に書きます。本文の `TaskItem`、`TaskList`、`Problem` も、このファイルに写してください。いちばん下に次の確かめを置き、`swift ch36/task_feed.swift` を実行して「合格」と出れば成功です。

```swift
// 偽物の通信で、TaskFeed の動きを確かめる
@MainActor
func checkFeed() async throws {
    var requested: [String?] = []
    var fails = false
    let feed = TaskFeed { cursor in
        requested.append(cursor)
        try await Task.sleep(for: .milliseconds(20))
        if fails { throw Problem(type: "about:blank", title: "切れた", status: 0) }
        let ids = cursor == nil ? [1, 2] : [2, 3]  // 2 が、2 回届いた
        return TaskList(tasks: ids.map(TaskItem.sample), nextCursor: cursor == nil ? "a" : nil)
    }

    async let first: Void = feed.loadMore()
    async let second: Void = feed.loadMore()
    _ = try await (first, second)
    precondition(requested == [nil], "同時に 2 回呼んでも、通信は 1 回")
    precondition(feed.tasks.map(\.id) == [1, 2])

    fails = true
    do { try await feed.loadMore(); preconditionFailure("失敗が伝わらない") } catch is Problem {}
    precondition(feed.tasks.map(\.id) == [1, 2], "失敗しても、読めた分は消えない")

    fails = false
    try await feed.loadMore()
    precondition(requested == [nil, "a", "a"], "失敗した続きから、やり直す")
    precondition(feed.tasks.map(\.id) == [1, 2, 3], "同じものは 1 つにする")

    try await feed.loadMore()
    precondition(requested.count == 3, "最後まで読んだら、もう頼まない")
    print("合格")
}

try await checkFeed()
```

`TaskItem.sample(_:)` は、確かめるための値を作る関数です。自分で書いてください。

**使い方のまとめ**

- `@Observable`：値が変わると、使っている画面が描き直される型にする。`import Observation` が要る
- `@ObservationIgnored`：画面に関係のない項目に付ける
- `let work = Task { … }` と `try await work.value`：処理を始めておき、あとから結果を待つ。同じ `work` を、2 か所で待ってもよい。中の失敗も、待っている所に伝わる
- `defer { … }`：メソッドを抜けるときに、必ず動く
- `Set(tasks.map(\.id)).contains(3)`：もう持っている番号かを調べる

### 36-5 ★★ 壊す変更を止める

演習 35-5 の `Compat` を `lib/compat.rb` に置き、2 つの説明書を比べる `script/api_diff.rb` を書いてください。壊す変更があれば表示し、終了コードを 1 にします。

```text
$ git show main:docs/openapi.yaml > tmp/old.yaml
$ ruby script/api_diff.rb tmp/old.yaml docs/openapi.yaml
応答 Task.notes: なくなった
応答 Task.title: null がありうるようになった
入力 TaskInput.due_on: 省略できなくなった
```

`Input` で終わる名前を入力、そのほかを応答とみなします。第 50 章では、これを CI で動かします。

### 36-6 ★★★ 2 回送られても、1 回

アプリが同じ `Idempotency-Key` ヘッダーを付けて送り直したら、タスクを 2 つ作らずに、1 回目と同じ返事を返すようにしてください。

```ruby
# test/integration/api/v1/idempotency_test.rb
require "test_helper"

class Api::V1::IdempotencyTest < ActionDispatch::IntegrationTest
  test "同じキーなら、2 回送っても 1 件しか作らず、同じ返事を返す" do
    assert_difference -> { Task.count }, 1 do
      create_task "牛乳", key: "k-1"
      first = response.body
      create_task "牛乳", key: "k-1"
      assert_response :created
      assert_equal first, response.body
    end
  end

  test "キーが違えば、別の頼みとして扱う。キーがなければ、いつもどおり" do
    assert_difference -> { Task.count }, 4 do
      create_task "牛乳", key: "k-1"
      create_task "牛乳", key: "k-2"
      2.times { create_task "牛乳" }
    end
  end

  test "同じキーで違う内容を送ると、断る" do
    create_task "牛乳", key: "k-1"
    assert_no_difference -> { Task.count } do
      create_task "卵", key: "k-1"
      assert_response :unprocessable_content
      assert_equal "/problems/idempotency-key-reused", response.parsed_body["type"]
    end
  end

  test "失敗したときは、キーを使ったことにしない" do
    create_task "", key: "k-1"
    assert_response :unprocessable_content
    assert_difference -> { Task.count }, 1 do
      create_task "", key: "k-1"
      assert_response :unprocessable_content
      create_task "牛乳", key: "k-2"
    end
  end

  private

  def create_task(title, key: nil)
    post api_v1_project_tasks_url(projects(:home)), as: :json,
      params: { title: title }, headers: { "Idempotency-Key" => key }.compact
  end
end
```

テストだけでは足りないことが 1 つあります。**同時に**届いたらどうなるでしょうか。サーバーを動かし、次のコマンドで 10 個を一度に送って、1 件だけ作られることを確かめてください。

```bash
seq 10 | xargs -P 10 -I{} curl -s -o /dev/null -w "%{http_code} " \
  -X POST http://localhost:3000/api/v1/projects/1/tasks \
  -H "Content-Type: application/json" -H "Idempotency-Key: same-1" \
  -d '{"title":"同時に 10 回"}'
```

**使い方のまとめ**

- `request.raw_post`：届いた本文を、そのままの文字列で読む
- `response.status`、`response.body`：`render` したあとなら、返すものが入っている
- `response.set_header("名前", "値")`：返事にヘッダーを付ける
- `performed?`：もう `render` などで、返事を決めたか
- `insert({ key: key }, unique_by: :key)`：同じ `key` の行があれば、何もしない。エラーにもならない
- `lock.find_by!(key: key)`：行をロックして読む。ほかの人がロックしていれば、終わるまで待つ

---

[前へ：第35章 API 設計](ch35-api-design.md) ｜ [目次](../README.md) ｜ [次へ：第37章 認証](ch37-authentication.md)
