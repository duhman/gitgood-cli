class Gitgood < Formula
  desc "Interactive Git learning experience for the terminal"
  homepage "https://github.com/yourusername/gitgood-cli"
  url "https://github.com/yourusername/gitgood-cli/releases/download/v0.1.0/gitgood-cli.tar.gz"
  sha256 "REPLACE_WITH_SHA256"
  license "MIT"

  def install
    bin.install "gitgood"
  end

  test do
    system "#{bin}/gitgood", "--version"
  end
end


